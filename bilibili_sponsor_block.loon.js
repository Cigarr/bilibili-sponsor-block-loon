
/**
 * B站空降助手 Loon插件版
 * 功能：自动识别并跳过B站视频中的赞助广告片段
 * 类型：http-response
 * 版本：1.0
 * 作者：基于SponsorBlock社区数据
 * 更新时间：2025-11-18
 */

(function() {
    'use strict';
    
    // SponsorBlock API配置
    const SPONSORBLOCK_API = 'https://sponsor.ajay.app';
    const CATEGORIES = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview'];
    
    // 支持的B站API域名
    const BILIBILI_DOMAINS = [
        'api.bilibili.com',
        'app.bilibili.com', 
        'grpc.biliapi.net',
        'api.live.bilibili.com'
    ];
    
    // 本地存储的广告片段数据
    let sponsorSegmentsCache = {};
    
    // 主处理函数
    if (typeof $response !== 'undefined') {
        const url = $request.url;
        
        if (isBilibiliVideoRequest(url)) {
            console.log(`[B站空降助手] 处理视频请求: ${url}`);
            
            try {
                let body = $response.body;
                let modified = false;
                
                if (typeof body === 'string') {
                    body = JSON.parse(body);
                }
                
                // 获取视频ID
                const videoInfo = extractVideoInfo(url, body);
                if (videoInfo) {
                    // 从SponsorBlock获取广告片段数据
                    const segments = await getSponsorSegments(videoInfo);
                    
                    if (segments && segments.length > 0) {
                        console.log(`[B站空降助手] 发现 ${segments.length} 个广告片段`);
                        
                        // 处理不同类型的响应
                        if (url.includes('/x/player/wbi/v2') || url.includes('/x/player/playurl')) {
                            body.data.sponsor_segments = segments;
                            modified = true;
                        }
                        
                        // 缓存数据
                        sponsorSegmentsCache[videoInfo.id] = segments;
                    }
                }
                
                if (modified) {
                    $done({
                        status: $response.status,
                        headers: $response.headers,
                        body: JSON.stringify(body)
                    });
                } else {
                    $done({});
                }
                
            } catch (error) {
                console.log(`[B站空降助手] 处理错误: ${error}`);
                $done({});
            }
        } else {
            $done({});
        }
    }
    
    // 检查是否为B站视频请求
    function isBilibiliVideoRequest(url) {
        return BILIBILI_DOMAINS.some(domain => url.includes(domain)) && 
               (url.includes('/x/player/') || 
                url.includes('/x/v2/history/') ||
                url.includes('/x/playurl'));
    }
    
    // 提取视频信息
    function extractVideoInfo(url, body) {
        let videoId = null;
        let videoType = 'bvid';
        
        // 从URL中提取视频ID
        const bvidMatch = url.match(/bvid=([^&]+)/);
        const avidMatch = url.match(/aid=([^&]+)/);
        
        if (bvidMatch) {
            videoId = bvidMatch[1];
            videoType = 'bvid';
        } else if (avidMatch) {
            videoId = avidMatch[1];
            videoType = 'aid';
        } else if (body && body.data && body.data.bvid) {
            videoId = body.data.bvid;
            videoType = 'bvid';
        } else if (body && body.data && body.data.aid) {
            videoId = body.data.aid;
            videoType = 'aid';
        }
        
        return videoId ? { id: videoId, type: videoType } : null;
    }
    
    // 从SponsorBlock获取广告片段
    async function getSponsorSegments(videoInfo) {
        // 先检查缓存
        if (sponsorSegmentsCache[videoInfo.id]) {
            return sponsorSegmentsCache[videoInfo.id];
        }
        
        try {
            const apiUrl = `${SPONSORBLOCK_API}/api/skipSegments?videoID=${videoInfo.id}&categories=${JSON.stringify(CATEGORIES)}`;
            
            const response = await $http.get({ url: apiUrl });
            
            if (response.status === 200 && response.data) {
                return response.data.map(segment => ({
                    start: segment.segment[0],
                    end: segment.segment[1],
                    category: segment.category,
                    action: 'skip'
                }));
            }
        } catch (error) {
            console.log(`[B站空降助手] 获取SponsorBlock数据失败: ${error}`);
        }
        
        return null;
    }
    
    // 用户手动标记广告片段（可选功能）
    function submitSponsorSegment(videoInfo, startTime, endTime, category) {
        try {
            const submissionData = {
                videoID: videoInfo.id,
                segments: [{
                    segment: [startTime, endTime],
                    category: category
                }]
            };
            
            $http.post({
                url: `${SPONSORBLOCK_API}/api/skipSegments`,
                header: { 'Content-Type': 'application/json' },
                body: JSON.stringify(submissionData)
            });
            
            console.log(`[B站空降助手] 提交广告片段: ${startTime}-${endTime} (${category})`);
        } catch (error) {
            console.log(`[B站空降助手] 提交片段失败: ${error}`);
        }
    }
    
    // 定时清理缓存
    if (typeof $cron !== 'undefined') {
        // 每天凌晨4点清理一次缓存
        if ($cron === '0 0 4 * * ?') {
            console.log('[B站空降助手] 执行定时缓存清理');
            sponsorSegmentsCache = {};
        }
    }
    
})();
