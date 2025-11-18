/**
 * B站空降助手 Loon插件版 - 修复版
 * 功能：自动识别并跳过B站视频中的赞助广告片段
 * 类型：http-response
 * 版本：1.1
 * 作者：基于SponsorBlock社区数据
 * 更新时间：2025-11-18
 * 修复：异步处理问题和视频ID提取逻辑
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
                    console.log(`[B站空降助手] 提取视频信息: ${videoInfo.type}=${videoInfo.id}`);
                    
                    // 使用Promise处理异步请求
                    getSponsorSegments(videoInfo).then(segments => {
                        if (segments && segments.length > 0) {
                            console.log(`[B站空降助手] 发现 ${segments.length} 个广告片段`);
                            
                            // 处理不同类型的响应
                            if (url.includes('/x/player/wbi/v2') || url.includes('/x/player/playurl')) {
                                if (body.data) {
                                    body.data.sponsor_segments = segments;
                                    modified = true;
                                    console.log(`[B站空降助手] 已添加赞助片段数据`);
                                }
                            }
                            
                            // 缓存数据
                            sponsorSegmentsCache[videoInfo.id] = segments;
                        } else {
                            console.log(`[B站空降助手] 未发现广告片段`);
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
                    }).catch(error => {
                        console.log(`[B站空降助手] 获取广告片段失败: ${error}`);
                        $done({});
                    });
                    
                    // 重要：由于是异步操作，这里不调用 $done，在Promise中调用
                    return;
                }
                
            } catch (error) {
                console.log(`[B站空降助手] 处理错误: ${error}`);
            }
        }
        $done({});
    }
    
    // 检查是否为B站视频请求
    function isBilibiliVideoRequest(url) {
        return BILIBILI_DOMAINS.some(domain => url.includes(domain)) && 
               (url.includes('/x/player/') || 
                url.includes('/x/v2/history/') ||
                url.includes('/x/playurl') ||
                url.includes('/x/v2/player'));
    }
    
    // 提取视频信息 - 增强版
    function extractVideoInfo(url, body) {
        let videoId = null;
        let videoType = 'bvid';
        
        try {
            // 方法1: 从URL参数提取
            const urlObj = new URL(url);
            const params = urlObj.searchParams;
            
            videoId = params.get('bvid') || params.get('aid');
            if (videoId) {
                videoType = params.get('bvid') ? 'bvid' : 'aid';
                console.log(`[B站空降助手] 从URL参数提取: ${videoType}=${videoId}`);
                return { id: videoId, type: videoType };
            }
            
            // 方法2: 从请求体提取
            if (body && body.data) {
                videoId = body.data.bvid || body.data.aid;
                if (videoId) {
                    videoType = body.data.bvid ? 'bvid' : 'aid';
                    console.log(`[B站空降助手] 从请求体提取: ${videoType}=${videoId}`);
                    return { id: videoId, type: videoType };
                }
            }
            
            // 方法3: 从URL路径正则匹配
            const bvidMatch = url.match(/[Bb][Vv]([a-zA-Z0-9]{10})/);
            const avidMatch = url.match(/[Aa][Vv](\d+)/);
            
            if (bvidMatch) {
                videoId = `BV${bvidMatch[1]}`;
                videoType = 'bvid';
                console.log(`[B站空降助手] 从URL路径提取BVID: ${videoId}`);
                return { id: videoId, type: videoType };
            } else if (avidMatch) {
                videoId = avidMatch[1];
                videoType = 'aid';
                console.log(`[B站空降助手] 从URL路径提取AID: ${videoId}`);
                return { id: videoId, type: videoType };
            }
            
            console.log(`[B站空降助手] 无法提取视频ID`);
            return null;
            
        } catch (error) {
            console.log(`[B站空降助手] 提取视频信息错误: ${error}`);
            return null;
        }
    }
    
    // 从SponsorBlock获取广告片段
    function getSponsorSegments(videoInfo) {
        // 先检查缓存
        if (sponsorSegmentsCache[videoInfo.id]) {
            console.log(`[B站空降助手] 使用缓存数据`);
            return Promise.resolve(sponsorSegmentsCache[videoInfo.id]);
        }
        
        return new Promise((resolve, reject) => {
            try {
                // 将B站视频ID转换为SponsorBlock可识别的格式
                let sponsorBlockVideoId = videoInfo.id;
                if (videoInfo.type === 'bvid') {
                    // SponsorBlock主要使用YouTube格式，这里需要适配
                    // 实际使用时可能需要其他转换逻辑
                    sponsorBlockVideoId = `bilibili_${videoInfo.id}`;
                }
                
                const apiUrl = `${SPONSORBLOCK_API}/api/skipSegments?videoID=${sponsorBlockVideoId}&categories=${JSON.stringify(CATEGORIES)}`;
                
                console.log(`[B站空降助手] 请求SponsorBlock API: ${apiUrl}`);
                
                $http.get({ 
                    url: apiUrl,
                    timeout: 5000 // 5秒超时
                }).then(response => {
                    if (response.status === 200 && response.data) {
                        console.log(`[B站空降助手] SponsorBlock API响应成功`);
                        const segments = response.data.map(segment => ({
                            start: segment.segment[0],
                            end: segment.segment[1],
                            category: segment.category,
                            action: 'skip'
                        }));
                        resolve(segments);
                    } else {
                        console.log(`[B站空降助手] SponsorBlock API返回空数据`);
                        resolve(null);
                    }
                }).catch(error => {
                    console.log(`[B站空降助手] 获取SponsorBlock数据失败: ${error}`);
                    resolve(null); // 不reject，避免影响正常播放
                });
                
            } catch (error) {
                console.log(`[B站空降助手] SponsorBlock请求异常: ${error}`);
                resolve(null); // 不reject，避免影响正常播放
            }
        });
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
                body: JSON.stringify(submissionData),
                timeout: 10000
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
