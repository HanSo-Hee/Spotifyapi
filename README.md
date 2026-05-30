---
title: Spotify Downloader
emoji: 🎵
colorFrom: green
colorTo: gray
sdk: docker
app_port: 7860
---

# Spotify Downloader API
**Built by: mrabhi2k3**

A fast and headless API wrapper around Spotidown.app that securely bypasses captchas and downloads Spotify tracks and playlists directly to your server.

Perfectly configured for instant deployment on **Hugging Face Spaces**.

---

## 📖 OpenAPI / Swagger Documentation

```yaml
openapi: 3.0.0
info:
  title: Spotify Downloader API
  description: API to securely scrape and download MP3s for Spotify tracks and playlists. Built by mrabhi2k3.
  version: 1.0.0
servers:
  - url: http://localhost:7860
    description: Local Server (Hugging Face Default)
paths:
  /download:
    post:
      summary: Download Spotify Track or Playlist
      description: Provide a Spotify Track or Playlist URL to download the `.mp3` files.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required:
                - url
              properties:
                url:
                  type: string
                  description: The Spotify Track or Playlist URL.
                  example: "https://open.spotify.com/track/1yvMUkIOTeUNtNWlWRgANS"
      responses:
        '200 (Track)':
          description: A successful MP3 file download.
          content:
            audio/mpeg:
              schema:
                type: string
                format: binary
        '200 (Playlist)':
          description: Returns a JSON confirmation with file paths of sequentially downloaded tracks.
          content:
            application/json:
              schema:
                type: object
                properties:
                  message:
                    type: string
                    example: "Playlist downloaded successfully"
                  files:
                    type: array
                    items:
                      type: string
                      example: "C:\\Users\\...\\Music\\spotify_1780129732074_Midnight_Sun.mp3"
        '400':
          description: Bad request (missing URL parameter).
          content:
            application/json:
              schema:
                type: object
                properties:
                  error:
                    type: string
                    example: "URL parameter is required"
        '500':
          description: Server or Scraping error.
          content:
            application/json:
              schema:
                type: object
                properties:
                  error:
                    type: string
                    example: "Failed to process the Spotify URL"
```

## 🚀 Easy Deployment (Free Forever)

This project relies on **Playwright** (a headless browser engine) to bypass Google reCAPTCHA automatically. Therefore, it **cannot** be deployed on Vercel or Netlify.

### Deploying to Hugging Face Spaces (Recommended)
1. Go to [Hugging Face Spaces](https://huggingface.co/spaces) and create a new Space.
2. Select **Docker** as the Space SDK.
3. Choose **Blank** template.
4. Push these files to the repository. The included `Dockerfile` will automatically install Playwright, configure the environment, and spin up the API for free!

---
*Developed with ❤️ by mrabhi2k3*