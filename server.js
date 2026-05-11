const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── Headers that mimic a real browser ────────────────────────────────────────
const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-GB,en;q=0.9',
  'Accept-Encoding': 'gzip, deflate, br',
  'Cache-Control': 'no-cache',
  'Pragma': 'no-cache',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Upgrade-Insecure-Requests': '1',
};

// ── Scrape route ──────────────────────────────────────────────────────────────
app.post('/api/scrape', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL required' });

  try {
    // Fetch the property page
    const pageRes = await axios.get(url, {
      headers: BROWSER_HEADERS,
      timeout: 15000,
      maxRedirects: 5,
    });

    const html = pageRes.data;
    const $ = cheerio.load(html);

    // ── Extract meta data ───────────────────────────────────────────────────
    const meta = (name) => {
      return $(`meta[property="${name}"]`).attr('content') ||
             $(`meta[name="${name}"]`).attr('content') || '';
    };

    // ── Extract images ──────────────────────────────────────────────────────
    const imageUrls = new Set();

    // High-res from anchor links
    $('a[href]').each((_, el) => {
      const href = $(el).attr('href') || '';
      if (/\.(jpg|jpeg|png|webp)(\?|$)/i.test(href)) {
        const abs = href.startsWith('http') ? href : new URL(href, url).href;
        imageUrls.add(abs);
      }
    });

    // img src
    $('img[src]').each((_, el) => {
      const src = $(el).attr('src') || '';
      const dataSrc = $(el).attr('data-src') || '';
      const srcset = $(el).attr('srcset') || '';
      [src, dataSrc].forEach(s => {
        if (s && /\.(jpg|jpeg|png|webp)/i.test(s) &&
            !s.includes('flag') && !s.includes('logo') &&
            !s.includes('icon') && !s.includes('avatar')) {
          const abs = s.startsWith('http') ? s : new URL(s, url).href;
          imageUrls.add(abs);
        }
      });
    });

    // ── Download images as base64 ───────────────────────────────────────────
    const imgArray = [...imageUrls].slice(0, 10);
    const base64Images = [];

    for (const imgUrl of imgArray) {
      try {
        const imgRes = await axios.get(imgUrl, {
          responseType: 'arraybuffer',
          timeout: 10000,
          headers: {
            ...BROWSER_HEADERS,
            'Accept': 'image/webp,image/apng,image/*,*/*;q=0.8',
            'Referer': url,
            'Sec-Fetch-Dest': 'image',
            'Sec-Fetch-Mode': 'no-cors',
            'Sec-Fetch-Site': 'cross-site',
          },
        });

        const contentType = imgRes.headers['content-type'] || 'image/jpeg';
        if (!contentType.includes('image')) continue;

        const b64 = Buffer.from(imgRes.data).toString('base64');
        if (b64.length > 5000) { // skip tiny images
          base64Images.push(`data:${contentType};base64,${b64}`);
        }
      } catch {
        // skip failed image
      }

      if (base64Images.length >= 8) break;
    }

    // ── Extract text data ───────────────────────────────────────────────────
    const title = meta('og:title') || $('h1').first().text().trim() || $('title').text().trim();
    const description = meta('og:description') || $('p').filter((_, el) => $(el).text().length > 80).first().text().trim();

    const bodyText = $('body').text();

    const priceMatch = bodyText.match(/[€£$]\s*[\d,]+(?:\.\d+)?|[\d,.]+\s*(?:EUR|GBP|SEK|kr)/i);
    const roomMatch  = bodyText.match(/(\d+)\s*(?:bed(?:room)?s?|sovrum)/i);
    const bathMatch  = bodyText.match(/(\d+)\s*(?:bath(?:room)?s?|badrum)/i);
    const sqmMatch   = bodyText.match(/(\d+)\s*m[²2]/i);
    const refMatch   = bodyText.match(/ref[:\s#]*([A-Z0-9-]+)/i);

    // Paragraphs for description
    const paragraphs = [];
    $('p').each((_, el) => {
      const t = $(el).text().trim();
      if (t.length > 60 && t.length < 1000) paragraphs.push(t);
    });

    // List items as highlights
    const highlights = [];
    $('li').each((_, el) => {
      const t = $(el).text().trim();
      if (t.length > 10 && t.length < 200 && highlights.length < 8) {
        highlights.push(t);
      }
    });

    res.json({
      title,
      address: $('h1').first().text().trim() || title,
      description: paragraphs.slice(0, 3).join(' ') || description,
      price: priceMatch ? priceMatch[0].trim() : '',
      rooms: roomMatch ? roomMatch[1] + ' bedrooms' : '',
      bathrooms: bathMatch ? bathMatch[1] + ' bathrooms' : '',
      sqm: sqmMatch ? sqmMatch[1] + ' m²' : '',
      ref: refMatch ? refMatch[1] : '',
      highlights: highlights.slice(0, 6),
      images: base64Images,
      source: new URL(url).hostname,
      url,
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
