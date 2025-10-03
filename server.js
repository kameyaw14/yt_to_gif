import ytdlExec from 'youtube-dl-exec'; // For YouTube downloading
import { execa } from 'execa'; // For FFmpeg commands
import express from 'express'; // For web server
import fs from 'fs-extra'; // For file operations
import path from 'path'; // For cross-platform file paths
import { fileURLToPath } from 'url'; // To derive __dirname in ESM

// Derive __dirname for ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Express app
const app = express();

// Parse URL-encoded form data
app.use(express.urlencoded({ extended: true }));

// Serve HTML form
app.get('/', (req, res) => {
  res.send(`
    <form action="/generate-gif" method="POST">
      <label>Paste YouTube Link:</label>
      <input type="text" name="youtubeUrl" required />
      <button type="submit">Generate GIF</button>
    </form>
  `);
});

// Handle GIF generation
app.post('/generate-gif', async (req, res) => {
  const youtubeUrl = req.body.youtubeUrl;

  // Validate YouTube URL
  if (!youtubeUrl.includes('youtube.com/watch?v=') && !youtubeUrl.includes('youtu.be/')) {
    return res.status(400).send('Invalid YouTube URL');
  }

  // Define file paths
  const tempVideo = path.join(__dirname, 'temp.mp4');
  const outputGif = path.join(__dirname, 'output.gif');

  try {
    // Fetch video info with youtube-dl-exec
    const info = await ytdlExec(youtubeUrl, {
      dumpSingleJson: true,
      noWarnings: true,
    });

    if (!info) {
      return res.status(404).send('Video not found');
    }

    console.log('Available formats:', info.formats ? info.formats.length : 0);

    // Download x seconds video clip
    const downloadResult = await ytdlExec(youtubeUrl, {
      output: tempVideo,
      format: 'worst[ext=mp4]/best[ext=mp4]',
      downloadSections: '*5-10',
      recodeVideo: 'mp4',
      noWarnings: true,
      quiet: false,
    });

    console.log('Download result:', downloadResult);

    // Verify video file exists
    if (!(await fs.pathExists(tempVideo))) {
      throw new Error('Download failed: No video file created');
    }

    // Check file size
    const stats = await fs.stat(tempVideo);
    console.log(`Downloaded video size: ${Math.round(stats.size / 1024)} KB`);

    // Validate MP4 with FFmpeg probe
    try {
      await execa('ffmpeg', ['-i', tempVideo, '-f', 'null', '-']);
    } catch (probeErr) {
      throw new Error(`Invalid MP4 file: ${probeErr.stderr || probeErr.message}`);
    }

    // Create animated GIF directly with FFmpeg
    await execa('ffmpeg', [
      '-i', tempVideo, // Input video
      '-t', '5', // Duration: x seconds
      '-vf', 'fps=10,scale=320:240:force_original_aspect_ratio=decrease,pad=320:240:(ow-iw)/2:(oh-ih)/2', // 10 FPS, scale to 320x240, center with padding
      '-loop', '0', // Infinite loop
      '-y', // Overwrite output
      outputGif, // Output GIF
    ]);

    // Verify GIF exists
    if (!(await fs.pathExists(outputGif))) {
      throw new Error('GIF creation failed: No output file');
    }

    // Send GIF as downloadable file
    res.download(outputGif, 'output.gif', async (err) => {
      if (err) {
        console.error('Download error:', err);
      }
      // Clean up temporary files
      await fs.remove(tempVideo);
      await fs.remove(outputGif);
    });
  } catch (err) {
    console.error('Error:', err);
    res.status(500).send(`Error generating GIF: ${err.message}. Try a different video or check server logs.`);
  }
});

// Start server
app.listen(3000, () => {
  console.log('Server running on http://localhost:3000');
});