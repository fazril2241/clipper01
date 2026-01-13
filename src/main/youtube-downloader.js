const { exec } = require('child_process');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const logger = require('../shared/logger');
const axios = require('axios');

class YouTubeDownloader {
  constructor() {
    this.isDownloading = false;
    this.MAX_RETRIES = 3;
    this.TIMEOUT = 60000; // 60 seconds
  }

  async downloadVideo(url, options = {}) {
    const {
      outputDir = path.join(process.cwd(), 'downloads'),
      quality = 'best',
      format = 'mp4'
    } = options;

    if (this.isDownloading) {
      throw new Error('Download already in progress');
    }

    this.isDownloading = true;
    logger.info(`Starting YouTube download: ${url}`);

    try {
      // Ensure output directory exists
      const fs = require('fs');
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      // Use yt-dlp for reliable downloading
      const videoId = this.extractVideoId(url);
      const uniqueId = uuidv4().substring(0, 8);
      const outputFilename = `youtube_${videoId}_${uniqueId}.%(ext)s`;
      const outputPath = path.join(outputDir, outputFilename);

      const ytdlp = require('yt-dlp-exec');
      
      const downloadOptions = {
        format: quality === 'best' ? 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best' : 'worst',
        output: outputPath,
        restrictFilenames: true,
        noWarnings: true,
        noProgress: false,
        verbose: process.env.NODE_ENV === 'development'
      };

      logger.info('Using yt-dlp for download (most reliable YouTube downloader)'); [[9]]

      let result;
      let retries = 0;

      while (retries < this.MAX_RETRIES) {
        try {
          result = await ytdlp(url, downloadOptions);
          
          if (result && result.files && result.files.length > 0) {
            logger.info(`Download successful: ${result.files[0].filename}`);
            return result.files[0].filename;
          }
          
          throw new Error('Download completed but no files found');
        } catch (error) {
          retries++;
          logger.warn(`Download attempt ${retries} failed: ${error.message}`);
          
          if (retries >= this.MAX_RETRIES) {
            throw new Error(`Download failed after ${this.MAX_RETRIES} attempts: ${error.message}`);
          }
          
          // Wait before retrying
          await new Promise(resolve => setTimeout(resolve, 2000 * retries));
        }
      }

    } finally {
      this.isDownloading = false;
    }
  }

  extractVideoId(url) {
    const patterns = [
      /(?:v=|\/)([0-9A-Za-z_-]{11}).*/,
      /(?:youtu\.be\/)([0-9A-Za-z_-]{11})/,
      /(?:embed\/)([0-9A-Za-z_-]{11})/
    ];

    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }

    throw new Error('Invalid YouTube URL');
  }

  async getVideoInfo(url) {
    try {
      const ytdlp = require('yt-dlp-exec');
      
      const info = await ytdlp(url, {
        dumpSingleJson: true,
        noWarnings: true,
        noProgress: true
      });

      return {
        title: info.title,
        duration: info.duration,
        uploader: info.uploader,
        viewCount: info.view_count,
        thumbnail: info.thumbnail,
        description: info.description.substring(0, 200) + '...'
      };
    } catch (error) {
      logger.error(`Failed to get video info: ${error.message}`);
      throw error;
    }
  }

  async validateYouTubeUrl(url) {
    try {
      const { data } = await axios.get(url, {
        timeout: 5000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
      
      return data.includes('youtube.com') || data.includes('youtu.be');
    } catch (error) {
      logger.warn(`URL validation failed: ${error.message}`);
      return false;
    }
  }
}

module.exports = new YouTubeDownloader();