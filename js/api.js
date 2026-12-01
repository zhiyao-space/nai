async function requestChatText(cfg, model, systemText, userText, maxTokens) {
  let b = (cfg.base || "").trim();
  if (!b) throw new Error("请先在设置中填写中转站地址");
  if (!/^https?:\/\//i.test(b)) b = "https://" + b;
  b = b.replace(/\/+$/, "");
  const res = await fetch(b + "/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + (cfg.key || "") },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemText },
        { role: "user", content: userText }
      ],
      max_tokens: maxTokens || 800
    })
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} ${t.slice(0, 140)}`);
  }
  const data = await res.json();
  return ((((data.choices || [])[0] || {}).message || {}).content || "");
}

/* 视觉聊天: 发多张图给中转站的看图模型, 返回文本回复 (AI 调和画风用) */
async function requestChatVision(cfg, model, systemText, userText, imageDataUris, maxTokens) {
  let b = (cfg.base || "").trim();
  if (!b) throw new Error("请先在设置中填写中转站地址");
  if (!/^https?:\/\//i.test(b)) b = "https://" + b;
  b = b.replace(/\/+$/, "");
  if (!model) throw new Error("请先在设置里选「视觉模型」");
  const content = [{ type: "text", text: userText }];
  for (const uri of imageDataUris || []) content.push({ type: "image_url", image_url: { url: uri } });
  const res = await fetch(b + "/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + (cfg.key || "") },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemText },
        { role: "user", content }
      ],
      max_tokens: maxTokens || 1200
    })
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} ${t.slice(0, 140)}`);
  }
  const data = await res.json();
  return ((((data.choices || [])[0] || {}).message || {}).content || "");
}

const NAI_MODELS = [
  { id: "nai-diffusion-4-5-curated", name: "NAI Diffusion V4.5 Curated", family: 4 },
  { id: "nai-diffusion-4-5-full", name: "NAI Diffusion V4.5 Full", family: 4 },
  { id: "nai-diffusion-4-5-inpainting", name: "NAI Diffusion V4.5 Inpainting", family: 4 },
  { id: "nai-diffusion-4-full", name: "NAI Diffusion V4 Full", family: 4 },
  { id: "nai-diffusion-4-curated-preview", name: "NAI Diffusion V4 Curated (Preview)", family: 4 },
  { id: "nai-diffusion-3", name: "NAI Diffusion V3", family: 3 },
  { id: "nai-diffusion-3-inpainting", name: "NAI Diffusion V3 Inpainting", family: 3 }
];

const QUALITY_TAGS = {
  3: "masterpiece, best quality, amazing quality",
  4: "very aesthetic, location, masterpiece, no text",
  0: "masterpiece, best quality"
};

const UCP_PRESETS = {
  3: "nsfw, lowres, {bad}, error, fewer, extra, missing, worst quality, jpeg artifacts, bad quality, watermark, unfinished, displeasing, chromatic aberration, signature, extra digits, artistic error, username, scan, [abstract]",
  4: "blurry, lowres, error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, multiple views, logo, too many watermarks",
  0: "lowres, bad quality, watermark, jpeg artifacts, worst quality"
};

const SAMPLERS_V45 = [
  { id: "k_euler", label: "标准 Euler" },
  { id: "k_euler_a", label: "多变 Euler A" },
  { id: "k_dpmpp_2m", label: "均衡 DPM++ 2M" },
  { id: "k_dpmpp_2m_sde", label: "细腻 DPM++ 2M SDE" },
  { id: "k_dpmpp_sde", label: "高细节 DPM++ SDE" }
];

const SAMPLERS_V3 = [
  { id: "k_euler", label: "标准 Euler" },
  { id: "k_euler_ancestral", label: "多变 Euler Ancestral" },
  { id: "k_heun", label: "慢速 Heun" },
  { id: "k_dpmpp_2s_ancestral", label: "随机 DPM++ 2S A" },
  { id: "k_dpmpp_2m", label: "均衡 DPM++ 2M" },
  { id: "k_dpmpp_sde", label: "高细节 DPM++ SDE" },
  { id: "ddim", label: "经典 DDIM" }
];

const NAI_DEFAULT_PATH = "/ai/generate-image";
const OPENAI_DEFAULT_PATH = "/v1/images/generations";
const REFERENCE_PIXEL_COUNT = 1011712;
const SIGMA_MAGIC_V45 = 58;
const SIGMA_MAGIC = 19;

function resolveApiUrl(base, format, pathOverride) {
  let b = (base || "").trim().replace(/\/+$/, "");
  let path = (pathOverride || "").trim();
  if (!path) path = format === "nai" ? NAI_DEFAULT_PATH : OPENAI_DEFAULT_PATH;
  if (!/^https?:\/\//i.test(b) && b) b = "https://" + b;
  if (!b) throw new Error("请先在设置中填写中转站地址");
  path = "/" + path.replace(/^\/+/, "").replace(/\/+$/, "");
  if (b.includes("/ai/generate-image") && path === NAI_DEFAULT_PATH) return b;
  if (/\/v1$/.test(b) && path.startsWith("/v1/")) path = path.slice(3);
  return b + path;
}

function modelFamily(modelId) {
  const m = NAI_MODELS.find((x) => x.id === modelId);
  if (m) return m.family;
  if (/-4(-|\b)|v4/.test(modelId)) return 4;
  if (/-3(-|\b)|v3/.test(modelId)) return 3;
  return 0;
}

const IMAGE_MODEL_PATTERN = /(nai|diffusion|dall-?e|flux|stable|sd[0-9]|sdxl|seedream|kolors|cogview|gpt-image|image)/i;

function looksLikeImageModel(modelId) {
  return IMAGE_MODEL_PATTERN.test(String(modelId || ""));
}

function isV45(modelId) {
  return String(modelId).includes("nai-diffusion-4-5");
}

function samplersFor(modelId) {
  return isV45(modelId) || modelFamily(modelId) === 4 ? SAMPLERS_V45 : SAMPLERS_V3;
}

/* 官方负向预设分级: Heavy(ucPreset=0) / Light(ucPreset=1) / None(ucPreset=3); Light 为 Heavy 去掉 nsfw 前缀 */
function getUcPresetString(family, level) {
  const heavy = UCP_PRESETS[family] || UCP_PRESETS[0];
  if (level === "none") return "";
  if (level === "light") return heavy.replace(/^nsfw, /, "");
  return heavy;
}

function ucPresetIndex(level) {
  return level === "none" ? 3 : level === "light" ? 1 : 0;
}

function composePrompt(rawPrompt, family, qualityOn) {
  const parts = [rawPrompt.trim()];
  if (qualityOn && QUALITY_TAGS[family]) parts.push(QUALITY_TAGS[family]);
  return parts.filter(Boolean).join(", ");
}

function computeSkipCfgAboveSigma(width, height, modelId) {
  const magic = isV45(modelId) ? SIGMA_MAGIC_V45 : SIGMA_MAGIC;
  const ratio = (width * height) / REFERENCE_PIXEL_COUNT;
  return +(Math.pow(ratio, 0.5) * magic).toFixed(3);
}

function buildNaiPayload(p) {
  const family = modelFamily(p.model);
  const isV4 = family === 4;
  const finalPrompt = composePrompt(p.prompt, family, p.qualityOn);
  const ucp = p.ucpOn && !p.negative.trim() ? getUcPresetString(family, p.ucLevel || "heavy") : p.negative.trim();
  const ucIdx = p.ucpOn && !p.negative.trim() ? ucPresetIndex(p.ucLevel || "heavy") : 3;
  const action = p.action || "generate";
  const i2i = action === "img2img" || action === "inpaint";

  const params = {
    params_version: isV4 ? 3 : 2,
    width: p.width,
    height: p.height,
    scale: p.scale,
    sampler: p.sampler,
    steps: p.steps,
    seed: p.seed,
    n_samples: p.n,
    ucPreset: ucIdx,
    qualityToggle: p.qualityOn,
    autoSmea: false,
    dynamic_thresholding: false,
    controlnet_strength: 1,
    legacy: false,
    add_original_image: action !== "generate",
    cfg_rescale: p.cfgRescale,
    noise_schedule: p.noiseSchedule,
    legacy_v3_extend: false,
    skip_cfg_above_sigma: p.variety > 0 ? computeSkipCfgAboveSigma(p.width, p.height, p.model) : null,
    uncond_scale: 1,
    inpaintImg2ImgStrength: action === "inpaint" ? p.strength : 0
  };

  if (i2i) {
    params.image = p.imageB64;
    params.strength = p.strength;
    params.noise = action === "img2img" ? p.noise : 0;
    params.extra_noise_seed = Math.max(0, p.seed - 1);
    params.color_correct = false;
  }
  if (action === "inpaint") {
    params.mask = p.maskB64;
  }

  if (isV4) {
    params.deliberate_euler_ancestral_bug = false;
    params.prefer_brownian = true;
    const chars = (p.characters || []).filter((c) => c.prompt && c.prompt.trim());
    const useCoords = !!p.useCoords && chars.length > 0;
    const refs = (p.preciseRefs || []).filter((r) => r && r.b64);
    /* 官方: 精准参考与氛围转移互斥, 同时存在时只发送精准参考 */
    const vibes = refs.length ? [] : (p.vibes || []).filter((v) => v.b64 || v.encoded);
 if (vibes.length) params.use_reference_image = true; /* 官方 V4 请求体: 有氛围图时置位 */

    params.negative_prompt = ucp;
    params.use_coords = useCoords;
    params.legacy_uc = false;
    params.image_format = "png";
    if (refs.length) {
      /* Precise Reference (官方 V4.5): director_reference_* 字段, secondary = 1 - fidelity */
      console.log("[precise] payload: director_reference x", refs.length, "vibes suppressed:", (p.vibes || []).length);
      params.director_reference_images = refs.map((r) => r.b64);
      params.director_reference_descriptions = refs.map((r) => ({ caption: { base_caption: (r.type || "character") + ((r.type || "character") !== "style" && r.styleAware === false ? " | style_aware:off" : ""), char_captions: [] }, legacy_uc: false }));
      params.director_reference_information_extracted = refs.map((r) => Math.round(Number(r.infoExtracted ?? 1) * 100) / 100);
      params.director_reference_strength_values = refs.map((r) => Number(r.strength ?? 1));
      params.director_reference_secondary_strength_values = refs.map((r) => Math.round((1 - Number(r.fidelity ?? 1)) * 100) / 100);
    }
    if (vibes.length) {
      params.normalize_reference_strength_multiple = true;
      params.reference_image_multiple = vibes.map((v) => v.encoded || v.b64);
      params.reference_information_extracted_multiple = vibes.map((v) => Number(v.infoExtracted ?? 1));
      params.reference_strength_multiple = vibes.map((v) => Number(v.referenceStrength ?? 0.6));
    }

    params.characterPrompts = chars.map((c) => ({
      prompt: c.prompt.trim(),
      uc: (c.negative || "").trim(),
      center: { x: c.x, y: c.y },
      enabled: true
    }));

    params.v4_prompt = {
      caption: {
        base_caption: finalPrompt,
        char_captions: chars.map((c) => ({
          char_caption: c.prompt.trim(),
          centers: [{ x: c.x, y: c.y }]
        }))
      },
      use_coords: useCoords,
      use_order: !!p.useOrder
    };

    params.v4_negative_prompt = {
      caption: {
        base_caption: ucp,
        char_captions: chars.map((c) => ({
          char_caption: (c.negative || "").trim(),
          centers: [{ x: c.x, y: c.y }]
        }))
      },
      legacy_uc: false
    };
  } else {
    params.uc = ucp;
    params.sm = !!p.smea;
    params.sm_dyn = !!p.smea && !!p.smeaDyn;
    const vibes = (p.vibes || []).filter((v) => v.b64 || v.encoded);
    if (vibes.length) {
      params.normalize_reference_strength = true;
      params.reference_image = vibes[0].encoded || vibes[0].b64;
      params.reference_information_extracted = Number(vibes[0].infoExtracted ?? 1);
      params.reference_strength = Number(vibes[0].referenceStrength ?? 0.6);
    }
    const merged = (p.characters || [])
      .filter((c) => c.prompt && c.prompt.trim())
      .map((c) => c.prompt.trim());
    if (merged.length) {
      params.input = [finalPrompt].concat(merged).join(" | ");
    }
  }

  return {
    input: params.input || finalPrompt,
    model: p.model,
    action,
    parameters: params
  };
}

/* OpenAI 官方 Images API 各模型支持的固定尺寸; gpt-image 系列不接受 steps/guidance_scale/seed 等扩展字段 */
const OPENAI_OFFICIAL_SIZES = {
  "gpt-image": ["1024x1024", "1536x1024", "1024x1536"],
  "dall-e-3": ["1024x1024", "1792x1024", "1024x1792"],
  "dall-e-2": ["256x256", "512x512", "1024x1024"]
};

function nearestOpenAiSize(size, allowed) {
  if (allowed.includes(size)) return size;
  const [w, h] = String(size).split("x").map(Number);
  if (!w || !h) return allowed[0];
  const ratio = Math.log(w / h);
  let best = allowed[0], bestDiff = Infinity;
  for (const s of allowed) {
    const [aw, ah] = s.split("x").map(Number);
    const d = Math.abs(Math.log(aw / ah) - ratio) + Math.abs(Math.log((aw * ah) / (w * h))) * 0.3;
    if (d < bestDiff) { bestDiff = d; best = s; }
  }
  return best;
}

/* 中转站通用模型 (flux/sd 等) 放行扩展字段; 官方 GPT 系列模型按官方参数收敛, 避免整单被拒 */
function adaptOpenAiBody(body) {
  const model = String(body.model || "");
  let family = null;
  for (const k of Object.keys(OPENAI_OFFICIAL_SIZES)) {
    if (model.includes(k)) { family = k; break; }
  }
  if (!family) return body;
  delete body.steps;
  delete body.guidance_scale;
  delete body.seed;
  /* 官方接口无独立负向词参数: 有填写时并入提示词引导避开, 空则直接移除 */
  if (body.negative_prompt) body.prompt = `${body.prompt}. Avoid: ${body.negative_prompt}`;
  delete body.negative_prompt;
  body.size = nearestOpenAiSize(body.size, OPENAI_OFFICIAL_SIZES[family]);
  if (family === "gpt-image") {
    delete body.response_format; /* gpt-image 固定返回 b64, 传该参数官方会报错 */
    body.quality = body.quality || "high";
  } else {
    body.response_format = "b64_json";
    if (family === "dall-e-3") body.quality = body.quality === "low" ? "standard" : "hd";
  }
  return body;
}

function buildOpenAiPayload(p) {
  const finalPrompt = composePrompt(p.prompt, 0, p.qualityOn);
  const chars = (p.characters || []).filter((c) => c.prompt && c.prompt.trim());
  const promptText = chars.length
    ? [finalPrompt].concat(chars.map((c) => c.prompt.trim())).join(" | ")
    : finalPrompt;

  const ucp = p.ucpOn && !p.negative.trim() ? getUcPresetString(0, p.ucLevel || "heavy") : p.negative.trim();
  const negChars = chars.map((c) => (c.negative || "").trim()).filter(Boolean);
  const negativeText = negChars.length
    ? [ucp].concat(negChars).join(" | ")
    : ucp;

  const body = {
    model: p.model,
    prompt: promptText,
    n: 1,
    size: `${p.width}x${p.height}`,
    response_format: "b64_json",
    steps: p.steps,
    guidance_scale: p.scale,
    seed: p.seed
  };
  if (negativeText) body.negative_prompt = negativeText;

  const action = p.action || "generate";
  if (action === "img2img" || action === "inpaint") {
    body.image = p.imageB64;
    body.strength = p.strength;
    if (action === "img2img") body.noise = p.noise;
    if (action === "inpaint" && p.maskB64) body.mask = p.maskB64;
  }
  return adaptOpenAiBody(body);
}

async function readErrorResponse(res) {
  let detail = "";
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      detail = json.message || json.error && (json.error.message || json.error) || json.detail || text;
    } catch (e) {
      detail = text;
    }
  } catch (e) {}
  detail = String(detail || "").slice(0, 300);
  const statusMap = {
    400: "请求被拒绝 (400)",
    401: "API Key 无效或未授权 (401)",
    402: "余额不足，请检查中转站账户 (402)",
    403: "无权限访问该资源 (403)",
    404: "接口路径不存在 (404)，请检查 Base URL 与请求路径",
    429: "请求过于频繁或配额用尽 (429)"
  };
  const prefix = statusMap[res.status] || `请求失败 (${res.status})`;
  throw new Error(detail ? `${prefix}: ${detail}` : prefix);
}

function friendlyNetworkError(e) {
  if (e && e.name === "AbortError") return e;
  if (e instanceof TypeError) {
    return new Error("无法连接中转站：请检查地址拼写和网络；地址没错的话，通常是中转站未开启跨域 (CORS)，需联系服务商处理");
  }
  return e;
}

async function generateNai(cfg, payload, signal) {
  const url = resolveApiUrl(cfg.base, "nai", cfg.path);
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${cfg.key}`,
        "accept": "application/x-zip-compressed, application/zip, application/json"
      },
      body: JSON.stringify(payload),
      signal
    });
  } catch (e) {
    throw friendlyNetworkError(e);
  }

  const ctype = res.headers.get("content-type") || "";
  if (!res.ok) {
    if (ctype.includes("application/json") || ctype.includes("text/plain") || ctype.includes("text/html")) {
      await readErrorResponse(res);
    }
    throw new Error(`请求失败 (${res.status})`);
  }
  if (ctype.includes("application/json")) {
    const json = await res.json();
    throw new Error(json.message || json.detail || "中转站返回了 JSON 而非图像数据，请确认接口格式选择正确");
  }

  const buffer = await res.arrayBuffer();
  const blobs = await extractPngsFromZip(buffer);
  if (!blobs.length) throw new Error("未能从响应中提取到 PNG 图像");
  return blobs;
}

async function generateOpenai(cfg, payload, signal) {
  const url = resolveApiUrl(cfg.base, "openai", cfg.path);
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${cfg.key}`
      },
      body: JSON.stringify(payload),
      signal
    });
  } catch (e) {
    throw friendlyNetworkError(e);
  }

  const ctype = res.headers.get("content-type") || "";
  if (!res.ok && ctype.includes("json")) await readErrorResponse(res);
  if (!res.ok) throw new Error(`请求失败 (${res.status})`);
  if (!ctype.includes("json")) throw new Error("中转站返回了非 JSON 响应，请确认接口格式选择正确");

  const json = await res.json();
  const data = json.data || [];
  if (!data.length) throw new Error(json.error && json.error.message || "响应中没有图像数据");

  const blobs = [];
  for (const item of data) {
    if (item.b64_json) {
      const bin = atob(item.b64_json);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      blobs.push(new Blob([bytes], { type: "image/png" }));
    } else if (item.url) {
      let r;
      try {
        r = await fetch(item.url);
        if (!r.ok) r = await fetch(item.url, { headers: { "Authorization": `Bearer ${cfg.key}` } });
      } catch (e) {
        throw friendlyNetworkError(e);
      }
      if (!r.ok) throw new Error(`下载图像失败 (${r.status})`);
      blobs.push(await r.blob());
    }
  }
  if (!blobs.length) throw new Error("响应格式无法识别，缺少 b64_json 或 url 字段");
  return blobs;
}

/* ---------- 空悲切中转站: Vibe 参考图需先编码 (/v1/ai/encode-vibe) ---------- */
const LS_VIBE_ENCODE_CACHE = "nai_vibe_encode_cache_v1";

function vibeCacheKey(b64, extracted, model) {
  let h = 0;
  const step = Math.max(1, Math.floor(b64.length / 4096));
  for (let i = 0; i < b64.length; i += step) h = (h * 31 + b64.charCodeAt(i)) >>> 0;
  return `${model}|${extracted}|${b64.length}|${h}`;
}

/* 三层缓存: 内存 ( 同步读 ) > localStorage ( 小容量 ) > IndexedDB ( 大容量, 主持久层 )
   localStorage 超配额会静默丢, 所以编码一律双写 IndexedDB, 启动时自动从 IndexedDB 恢复回内存 */
let vibeEncodeMem = null;

function loadVibeEncodeCache() {
  if (!vibeEncodeMem) {
    try { vibeEncodeMem = JSON.parse(localStorage.getItem(LS_VIBE_ENCODE_CACHE) || "{}") || {}; } catch (e) { vibeEncodeMem = {}; }
  }
  return vibeEncodeMem;
}

function saveVibeEncodeCache(cache) {
  vibeEncodeMem = cache;
  try { localStorage.setItem(LS_VIBE_ENCODE_CACHE, JSON.stringify(cache)); } catch (e) { /* 超配额静默, 交给 IndexedDB 兜底 */ }
  if (typeof dbKvSet === "function") dbKvSet(LS_VIBE_ENCODE_CACHE, cache); /* 异步双写, 不阻塞 */
}

function getCachedVibeEncoded(b64, extracted, model) {
  return loadVibeEncodeCache()[vibeCacheKey(b64, extracted, model)] || null;
}

function putCachedVibeEncoded(b64, extracted, model, encoded) {
  const cache = loadVibeEncodeCache();
  cache[vibeCacheKey(b64, extracted, model)] = encoded;
  saveVibeEncodeCache(cache);
}

/* 启动恢复: IndexedDB 里可能有 localStorage 装不下而丢失的编码 */
(async () => {
  if (typeof dbKvGet !== "function") return;
  const rec = await dbKvGet(LS_VIBE_ENCODE_CACHE);
  if (rec && typeof rec === "object" && Object.keys(rec).length) {
    const mem = loadVibeEncodeCache();
    let added = 0;
    for (const k of Object.keys(rec)) if (!(k in mem)) { mem[k] = rec[k]; added++; }
    if (added) {
      console.log(`[vibe] 从 IndexedDB 恢复 ${added} 条编码缓存`);
      try { localStorage.setItem(LS_VIBE_ENCODE_CACHE, JSON.stringify(mem)); } catch (e) { /* 装不下没关系, 内存已有 */ }
    }
  }
})();

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function encodeVibe(cfg, b64, infoExtracted, model, signal) {
  const cached = getCachedVibeEncoded(b64, infoExtracted, model);
  if (cached) return cached;
  const url = resolveApiUrl(cfg.base, "nai", "/ai/encode-vibe");
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${cfg.key}` },
      body: JSON.stringify({ image: b64, information_extracted: Number(infoExtracted ?? 1), model }),
      signal
    });
  } catch (e) {
    throw friendlyNetworkError(e);
  }
  if (!res.ok) await readErrorResponse(res);
  const encoded = arrayBufferToBase64(await res.arrayBuffer());
  if (!encoded) throw new Error("氛围图编码失败: 服务端返回空数据");
  putCachedVibeEncoded(b64, infoExtracted, model, encoded);
  return encoded;
}

/* 编码结果随图片数据+提取强度+模型缓存, 命中缓存不重复扣编码费 */
async function ensureVibesEncoded(cfg, params, signal) {
  const vibes = (params.vibes || []).filter((v) => v && v.b64);
  if (!vibes.length) return;
  for (const v of vibes) {
    if (typeof toast === "function") toast("正在编码氛围参考图…", "info");
    v.encoded = await encodeVibe(cfg, v.b64, v.infoExtracted ?? 1, params.model, signal);
  }
}

/* ---------- 空悲切 Chat 协议 (/v1/chat/completions + JSON 消息体) ----------
   逆向自 MochiNai 官方前端: 精准参考=character_references, 氛围=controlnet.images,
   响应为 Markdown data URI 图片 */
function kbqDataUri(b64, mime) {
  return "data:" + (mime || "image/png") + ";base64," + b64;
}

function buildKbqChatPayload(p) {
  const s = {
    prompt: composePrompt(p.prompt, modelFamily(p.model), p.qualityOn),
    size: [p.width, p.height],
    steps: p.steps,
    scale: p.scale,
    sampler: p.sampler,
    image_format: "png",
    noise_schedule: p.noiseSchedule
  };
  if (p.negative.trim()) s.negative_prompt = p.negative.trim();
  else if (p.ucpOn) s.negative_prompt = getUcPresetString(modelFamily(p.model), p.ucLevel || "heavy");
  if (Number.isFinite(p.seed) && p.seed >= 0) s.seed = p.seed;
  if (p.cfgRescale > 0) s.cfg_rescale = p.cfgRescale;
  if (p.variety > 0) s.variety_boost = true;

  const action = p.action || "generate";
  if (action === "img2img") {
    s.i2i = { image: kbqDataUri(p.imageB64), strength: p.strength, noise: p.noise };
  } else if (action === "inpaint") {
    s.inpaint = { image: kbqDataUri(p.imageB64), mask: kbqDataUri(p.maskB64), strength: p.strength };
  }

  if (p.characters && p.characters.length && (p.useCoords || p.characters.some((c) => c.prompt))) {
    s.characters = p.characters.map((c) => {
      const o = { prompt: c.prompt || "" };
      if (c.uc || c.negativePrompt) o.negative_prompt = c.uc || c.negativePrompt;
      if (p.useCoords && c.center) o.position = c.center;
      return o;
    });
    s.use_coords = !!p.useCoords;
  }

  if (p.vibes && p.vibes.length) {
    const imgs = p.vibes.filter((v) => v.b64 || v.encoded).map((v) => {
      if (!v.b64) throw new Error("Chat 协议的氛围图需要原图: 请在氛围面板重新上传该参考图 (纯编码条目仅官方 NAI 格式支持)");
      return { image: kbqDataUri(v.b64), info_extracted: Math.min(1, Math.max(0.01, Number(v.infoExtracted ?? 1))), strength: Math.min(1, Math.max(0.01, Number(v.referenceStrength ?? 0.6))) };
    });
    if (imgs.length) s.controlnet = { images: imgs };
  }

  if (p.preciseRefs && p.preciseRefs.length) {
    s.character_references = p.preciseRefs.map((r) => ({
      image: kbqDataUri(r.b64),
      type: r.type === "style" ? "style" : "character",
      fidelity: Math.min(1, Math.max(0, Number(r.fidelity ?? 1))),
      strength: Math.min(1, Math.max(0, Number(r.strength ?? 1)))
    }));
    console.log("[kbq] character_references x", s.character_references.length);
  }
  console.log("[kbq] chat payload:", Object.keys(s).join(","));
  return s;
}

async function generateKbqChat(cfg, payload, signal) {
  /* 用户 Base URL 可能带 /v1 结尾 (如空悲切线路), 统一剥掉再拼完整路径, 避免 /v1/v1 */
  const base = cfg.base.replace(/\/+$/, "").replace(/\/v1$/, "");
  let res;
  try {
    res = await fetch(base + "/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${cfg.key}` },
      body: JSON.stringify({ model: cfg.model, messages: [{ role: "user", content: JSON.stringify(payload) }], stream: false }),
      signal
    });
  } catch (e) {
    throw friendlyNetworkError(e);
  }
  if (!res.ok) await readErrorResponse(res);
  const json = await res.json().catch(() => null);
  const content = json && json.choices && json.choices[0] && json.choices[0].message ? String(json.choices[0].message.content || "") : "";
  const m = content.match(/!\[[^\]]*\]\((data:image\/[^;)]+;base64,([^)]+)\))/) || content.match(/(data:image\/[a-z]+;base64,([A-Za-z0-9+/=]{100,}))/);
  if (!m) throw new Error("Chat 响应中没有找到图片 (data URI)，原始回复前 200 字: " + content.slice(0, 200));
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return [new Blob([bytes], { type: "image/png" })];
}

async function requestGeneration(cfg, params, signal) {
  /* 参考图通道: 中转站不接受原始图片 Base64, 需先 encode-vibe 编码;
     OpenAI Images 端点不支持氛围字段, 带氛围图时改走原生端点 */
  const hasRefs = (params.vibes || []).some((v) => v && v.b64) || (params.preciseRefs || []).some((r) => r && r.b64);
  if (hasRefs) {
    /* 精准参考走原始 base64 (director_reference_images), 无需 encode-vibe; 只在有氛围图时编码 */
    if ((params.preciseRefs || []).some((r) => r && r.b64) && !(params.vibes || []).some((v) => v && v.b64)) {
      /* 仅精准参考: 跳过氛围编码, 直接走原生端点 */
      console.log("[precise] only director refs, skip vibe encode");
      if (cfg.format === "kbq") return generateKbqChat(cfg, buildKbqChatPayload(params), signal);
      if (cfg.format === "openai") return generateNai(cfg, buildNaiPayload(params), signal);
    } else {
      await ensureVibesEncoded(cfg, params, signal);
      if (cfg.format === "kbq") return generateKbqChat(cfg, buildKbqChatPayload(params), signal);
      if (cfg.format === "openai") return generateNai(cfg, buildNaiPayload(params), signal);
    }
  }
  if (cfg.format === "kbq") return generateKbqChat(cfg, buildKbqChatPayload(params), signal);
  const payload = cfg.format === "openai" ? buildOpenAiPayload(params) : buildNaiPayload(params);
  return cfg.format === "openai" ? generateOpenai(cfg, payload, signal) : generateNai(cfg, payload, signal);
}

async function fetchModelList(cfg) {
  let b = (cfg.base || "").trim().replace(/\/+$/, "");
  if (!b) throw new Error("请先填写中转站地址");
  if (!/^https?:\/\//i.test(b)) b = "https://" + b;
  const url = /\/v1$/.test(b) ? b + "/models" : b + "/v1/models";
  let res;
  try {
    res = await fetch(url, { headers: { "Authorization": `Bearer ${cfg.key}` } });
  } catch (e) {
    throw friendlyNetworkError(e);
  }
  if (!res.ok) await readErrorResponse(res);
  const json = await res.json();
  const ids = (json.data || []).map((m) => m.id).filter(Boolean).sort();
  return ids;
}
