/**
 * WORLD PULSE · 免费 Cloudflare Worker 划词生动讲解代理（约 60 行）
 * 优点：把你的免费 Gemini 或硅基流动 API Key 安全藏在 Cloudflare 后台，
 *       iPhone 浏览器完全不暴露 Key，且每天免费 100,000 次请求！
 *
 * 部署步骤：
 * 1. 登录 https://dash.cloudflare.com -> Workers & Pages -> Create Worker
 * 2. 粘贴本文件代码并点击 Deploy
 * 3. 在 Worker 的 Settings -> Variables and Secrets 添加机密环境变量：
 *    - 若用 Google Gemini 免费版：添加 GEMINI_API_KEY
 *    - 若用硅基流动免费版：添加 SILICONFLOW_API_KEY
 * 4. 把 Worker 的网址填进 App 右上角设置里的「Cloudflare Worker 地址」即可！
 */

export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Content-Type': 'application/json; charset=utf-8'
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: cors });
    }
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method Not Allowed' }), { status: 405, headers: cors });
    }

    try {
      const { term = '', context = '' } = await request.json();
      if (!term.trim()) {
        return new Response(JSON.stringify({ error: 'Missing term' }), { status: 400, headers: cors });
      }

      const prompt = `你是一位擅长把硬核军事、地缘政治、宏观金融和科技专业术语讲得生动有趣、一听就懂的中文科普专家。
请针对用户选中的词汇：「${term.trim()}」
参考新闻上下文：${String(context).slice(0, 320) || '无'}

请严格只返回一个合法 JSON 对象，不要包含 markdown 代码块标记：
{
  "category": "2-6字领域标签",
  "summary": "60字以内精准大白话含义",
  "analogy": "80字以内生动日常生活比喻，一秒秒懂",
  "impact": "80字以内说明在当前局势或本条新闻中的意义"
}`;

      let rawText = '{}';

      if (env.GEMINI_API_KEY) {
        const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json', temperature: 0.4 }
            })
          }
        );
        const json = await res.json();
        rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      } else if (env.SILICONFLOW_API_KEY) {
        const res = await fetch('https://api.siliconflow.cn/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.SILICONFLOW_API_KEY}`
          },
          body: JSON.stringify({
            model: env.SILICONFLOW_MODEL || 'Qwen/Qwen2.5-7B-Instruct',
            temperature: 0.4,
            messages: [
              { role: 'system', content: '你只输出合法 JSON 对象。' },
              { role: 'user', content: prompt }
            ]
          })
        });
        const json = await res.json();
        rawText = json?.choices?.[0]?.message?.content || '{}';
      } else {
        return new Response(
          JSON.stringify({ error: '请在 Cloudflare Worker Secrets 配置 GEMINI_API_KEY 或 SILICONFLOW_API_KEY' }),
          { status: 500, headers: cors }
        );
      }

      const cleaned = rawText.replace(/^```json\s*|\s*```$/gi, '').trim();
      const match = cleaned.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(match ? match[0] : cleaned);
      return new Response(JSON.stringify(parsed), { headers: cors });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message || 'Server error' }), { status: 500, headers: cors });
    }
  }
};
