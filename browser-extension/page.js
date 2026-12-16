// Save to Hari (L-547): reads the page's own details. Runs in the extension's
// isolated world when a menu item is clicked; defines helpers, returns nothing.
(() => {
  const clip = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const meta = (selector) => clip(document.querySelector(selector)?.getAttribute("content") ?? "", 2000);
  const absolute = (value) => {
    try {
      return value ? new URL(value, document.baseURI).href : "";
    } catch {
      return "";
    }
  };

  function videoFor(srcUrl) {
    if (!srcUrl) return null;
    for (const video of document.querySelectorAll("video")) {
      if (video.currentSrc === srcUrl || video.src === srcUrl) return video;
      for (const source of video.querySelectorAll("source")) if (source.src === srcUrl) return video;
    }
    return null;
  }

  globalThis.__hariDetails = (srcUrl) => {
    const icon =
      document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href") ||
      document.querySelector('link[rel~="icon"][sizes="32x32"]')?.getAttribute("href") ||
      document.querySelector('link[rel~="icon"]')?.getAttribute("href") ||
      "/favicon.ico";
    const keywords = [
      ...meta('meta[name="keywords"]').split(","),
      ...[...document.querySelectorAll('meta[property="article:tag"], meta[property="video:tag"]')].map(
        (node) => node.getAttribute("content") ?? "",
      ),
    ]
      .map((word) => clip(word, 60))
      .filter(Boolean)
      .slice(0, 30);
    const video = videoFor(srcUrl);
    return {
      title: meta('meta[property="og:title"]') || meta('meta[name="twitter:title"]') || clip(document.title, 300),
      siteName: meta('meta[property="og:site_name"]') || meta('meta[name="application-name"]') || location.hostname.replace(/^www\./, ""),
      description: meta('meta[property="og:description"]') || meta('meta[name="description"]') || meta('meta[name="twitter:description"]'),
      image: absolute(meta('meta[property="og:image"]') || meta('meta[property="og:image:url"]') || meta('meta[name="twitter:image"]')),
      poster: video ? absolute(video.poster) : "",
      icon: absolute(icon),
      canonical: absolute(document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? ""),
      keywords,
    };
  };

  // A blob: picture or video lives only in the page: read it here, in parts.
  globalThis.__hariBlob = async (srcUrl, offset, size) => {
    if (offset === 0 || globalThis.__hariBlobUrl !== srcUrl) {
      const response = await fetch(srcUrl);
      globalThis.__hariBlobData = await response.blob();
      globalThis.__hariBlobUrl = srcUrl;
    }
    const blob = globalThis.__hariBlobData;
    const part = blob.slice(offset, offset + size);
    const bytes = new Uint8Array(await part.arrayBuffer());
    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000)
      binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    const done = offset + size >= blob.size;
    if (done) {
      globalThis.__hariBlobData = null;
      globalThis.__hariBlobUrl = null;
    }
    return { total: blob.size, type: blob.type, data: btoa(binary), done };
  };
})();
