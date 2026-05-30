const { chromium } = require('playwright');
const axios = require('axios');
const cheerio = require('cheerio');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const os = require('os');

const BASE_URL = 'https://spotidown.app';
const PAGE_URL = `${BASE_URL}/id4`;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';

// Logger without chalk to prevent ESM require issues
const log = {
  info: (msg) => console.log('ℹ', msg),
  success: (msg) => console.log('✔', msg),
  warn: (msg) => console.log('⚠', msg),
  error: (msg) => console.error('✖', msg),
  debug: (msg) => console.log('→', msg),
  token: (msg) => console.log('🔑', msg.substring(0, 80) + '...')
};

function waitForRecaptchaToken(page) {
  const timeoutMs = 60000;

  const tokenFromDom = page.waitForFunction(() => {
    const el = document.querySelector('textarea[name="g-recaptcha-response"], input[name="g-recaptcha-response"]');
    return el && el.value && el.value.trim().length ? el.value.trim() : false;
  }, { timeout: timeoutMs });

  const tokenFromResponse = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      page.off('response', onResponse);
      reject(new Error(`Timeout waiting for reCAPTCHA token (${timeoutMs / 1000} seconds)`));
    }, timeoutMs);

    async function onResponse(response) {
      const url = response.url();
      if (url.includes('recaptcha/api2/reload')) {
        try {
          const body = await response.text();
          const match = body.match(/\["rresp","([^"]+)"/);
          if (match && match[1]) {
            clearTimeout(timeout);
            page.off('response', onResponse);
            resolve(match[1]);
            return;
          }
          const altMatch = body.match(/"([0-9a-zA-Z_\-]{400,})"/);
          if (altMatch) {
            clearTimeout(timeout);
            page.off('response', onResponse);
            resolve(altMatch[1]);
            return;
          }
          if (body.length > 400 && /^[0-9a-zA-Z_\-]+$/.test(body.trim())) {
            clearTimeout(timeout);
            page.off('response', onResponse);
            resolve(body.trim());
          }
        } catch (e) {
          // ignore parse errors and keep waiting
        }
      }
    }

    page.on('response', onResponse);
  });

  return Promise.race([tokenFromDom, tokenFromResponse]);
}

async function scrapeSpotify(spotifyUrl) {
  // Validate URL
  if (!spotifyUrl || !spotifyUrl.includes('spotify.com')) {
    throw new Error('Invalid Spotify URL');
  }

  log.info('🚀 Starting Spotify download process...');
  log.info('Opening headless browser...');

  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-blink-features=AutomationControlled'
    ]
  });

  const context = await browser.newContext({
    userAgent: USER_AGENT,
    viewport: { width: 1280, height: 720 }
  });
  const page = await context.newPage();

  try {
    // Open Spotidown page
    log.info('Accessing Spotidown page...');
    await page.goto(PAGE_URL, { waitUntil: 'networkidle', timeout: 30000 });
    log.success('Page opened');

    // Fill URL input
    const inputSelector = 'input[name="url"]';
    await page.waitForSelector(inputSelector, { timeout: 10000 });
    await page.fill(inputSelector, spotifyUrl);
    log.debug('Spotify link filled into input');

    // Click submit button
    const submitButton = page.locator('button[type="submit"]');
    await submitButton.click();
    log.debug('Download button clicked, waiting for reCAPTCHA...');

    // Wait for reCAPTCHA token
    const captchaToken = await waitForRecaptchaToken(page);
    log.token(captchaToken);
    log.success('reCAPTCHA token obtained');

    // Get cookie
    const cookies = await context.cookies();
    const cookieString = cookies.map(c => `${c.name}=${c.value}`).join('; ');
    log.debug('Cookie saved');

    // Get dynamic CSRF token
    let dynamicToken = await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input[type="hidden"]'));
      const tokenInput = inputs.find(i => i.name && i.name !== 'g-recaptcha-response');
      return tokenInput ? { name: tokenInput.name, value: tokenInput.value } : null;
    });

    let tokenName = '_TVduF';
    let tokenValue = 'c610e35d01b90773f468e2847a812b16';

    if (dynamicToken) {
      tokenName = dynamicToken.name;
      tokenValue = dynamicToken.value;
      log.success(`Dynamic token found: ${tokenName} = ${tokenValue}`);
    } else {
      log.warn('Dynamic token not found, using static fallback.');
    }

    // Close browser since it is no longer needed
    await browser.close();
    log.info('Browser closed, continuing to download process...');

    // Create axios instance with cookie
    const axiosInstance = axios.create({
      headers: {
        'User-Agent': USER_AGENT,
        'Origin': BASE_URL,
        'Referer': PAGE_URL,
        'Cookie': cookieString
      }
    });

    // First request to /action
    log.info('Sending first request to /action...');
    const form1 = new FormData();
    form1.append('url', spotifyUrl);
    form1.append('g-recaptcha-response', captchaToken);
    form1.append(tokenName, tokenValue);

    const resp1 = await axiosInstance.post(`${BASE_URL}/action`, form1, {
      headers: { ...form1.getHeaders() }
    });

    if (resp1.data.error) {
      throw new Error(resp1.data.error);
    }
    log.success('First response successful, parsing HTML...');

    const $ = cheerio.load(resp1.data.data);
    
    // Check if it's a playlist
    if ($('#download-full-album').length > 0) {
      console.log('ℹ Detected Playlist. Downloading tracks sequentially...');
      const filePaths = [];
      const forms = $('form[name="submitspurl"]').toArray();
      
      const tmpDir = path.join(os.homedir(), 'Music');
      if (!fs.existsSync(tmpDir)) {
        fs.mkdirSync(tmpDir, { recursive: true });
      }

      for (let i = 0; i < forms.length; i++) {
        const el = forms[i];
        const payload = new URLSearchParams();
        const inputs = $(el).find('input[type="hidden"]');
        let trackName = `track_${i+1}`;
        
        inputs.each((_, input) => {
          payload.append($(input).attr('name'), $(input).val());
          if ($(input).attr('name') === 'data') {
            try {
              const decoded = Buffer.from($(input).val(), 'base64').toString('utf8');
              trackName = JSON.parse(decoded).name.replace(/[^a-z0-9]/gi, '_');
            } catch(e) {}
          }
        });

        console.log(`ℹ Downloading track ${i+1}/${forms.length}: ${trackName}...`);
        try {
          const respTrack = await axios.post(
            `${BASE_URL}/action/track`,
            payload,
            {
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Cookie': cookieString,
                'Referer': PAGE_URL,
                'User-Agent': USER_AGENT
              },
              responseType: 'json',
              validateStatus: () => true
            }
          );

          if (respTrack.data && respTrack.data.error) {
            console.error(`Failed to download ${trackName}: ${respTrack.data.error}`);
            continue;
          }

          // The JSON data contains HTML with the actual download link
          const trackHtml = respTrack.data.data;
          const track$ = cheerio.load(trackHtml);
          const dlLink = track$('a.abutton').filter((i, el) => track$(el).text().includes('Download Mp3')).attr('href');

          if (!dlLink) {
            console.error(`Failed to extract download link for ${trackName}`);
            continue;
          }

          console.log(`ℹ Found download link for ${trackName}, downloading file...`);
          
          const mp3Resp = await axios.get(dlLink, {
            headers: {
              'User-Agent': USER_AGENT,
              'Referer': BASE_URL
            },
            responseType: 'stream',
            validateStatus: () => true
          });

          const fileName = `spotify_${Date.now()}_${trackName}.mp3`;
          const filePath = path.join(tmpDir, fileName);
          const writer = fs.createWriteStream(filePath);
          mp3Resp.data.pipe(writer);

          await new Promise((resolve, reject) => {
            writer.on('finish', resolve);
            writer.on('error', reject);
          });
          
          filePaths.push(filePath);
          console.log(`✔ Downloaded: ${fileName}`);
        } catch (e) {
          console.error(`Error downloading ${trackName}: ${e.message}`);
        }
      }
      return { isPlaylist: true, filePaths };
    }

    const downloadForm = $('form[name="submitspurl"]');
    if (!downloadForm.length) {
      throw new Error('Download form not found');
    }

    console.log('→ Hidden data:');
    const payload = new URLSearchParams();
    const inputs = downloadForm.find('input[type="hidden"]');
    inputs.each((_, el) => {
      payload.append($(el).attr('name'), $(el).val());
      console.log(`→   ${$(el).attr('name').padEnd(5)}: ${$(el).val().substring(0, 40)}...`);
    });

    console.log('ℹ Sending second request (download form)...');
    const resp2 = await axios.post(
      `${BASE_URL}/action`,
      payload,
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Cookie': cookieString,
          'Referer': PAGE_URL,
          'User-Agent': USER_AGENT
        },
        responseType: 'stream',
        validateStatus: () => true
      }
    );

    // Check if server replied with JSON error
    if (resp2.headers['content-type'] && resp2.headers['content-type'].includes('application/json')) {
      let body = '';
      resp2.data.on('data', chunk => body += chunk);
      await new Promise(r => resp2.data.on('end', r));
      const errJson = JSON.parse(body);
      throw new Error(errJson.error || 'Failed to get file');
    }

    const tmpDir = path.join(os.homedir(), 'Music');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    const fileName = `spotify_${Date.now()}.mp3`;
    const filePath = path.join(tmpDir, fileName);
    const writer = fs.createWriteStream(filePath);
    resp2.data.pipe(writer);

    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    console.log(`✔ 🎉 Download complete: ${filePath}`);
    return { filePath };

  } catch (err) {
    log.error(`Error: ${err.message}`);
    if (browser && browser.isConnected()) {
      await browser.close();
    }
    throw err;
  }
}

module.exports = { scrapeSpotify };