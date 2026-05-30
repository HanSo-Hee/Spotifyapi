const express = require('express');
const { scrapeSpotify } = require('./spotidown');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 7860;

app.use(express.json());

app.post('/download', async (req, res) => {
  try {
    const { url } = req.body;
    if (!url) {
      return res.status(400).json({ error: 'Spotify URL must be provided' });
    }

    console.log(`Processing: ${url}`);
    const result = await scrapeSpotify(url);

    if (result.isPlaylist) {
      console.log(`Successfully fetched and downloaded playlist with ${result.filePaths.length} tracks.`);
      return res.json({
        message: 'Playlist downloaded successfully',
        files: result.filePaths
      });
    }

    const filePath = result.filePath;
    res.download(filePath, (err) => {
      if (err) {
        console.error('Failed to send file:', err);
      }
      console.log(`File successfully saved and kept at: ${filePath}`);
    });
  } catch (err) {
    console.error('Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server is running on port ${PORT}`);
});