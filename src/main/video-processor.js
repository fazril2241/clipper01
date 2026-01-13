const { exec } = require('child_process');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static').path;
const { v4: uuidv4 } = require('uuid');
const logger = require('../shared/logger');
const { getUniqueClipName } = require('../shared/utils');

// Set FFmpeg path globally
ffmpeg.setFfmpegPath(ffmpegPath);

class VideoProcessor {
  constructor() {
    this.isProcessing = false;
    this.processQueue = [];
    this.MAX_CONCURRENT_PROCESSES = 2;
  }

  async detectScenes(videoPath, outputDir, clipCount = 5) {
    return new Promise((resolve, reject) => {
      if (this.isProcessing) {
        reject(new Error('Processing already in progress'));
        return;
      }

      this.isProcessing = true;
      logger.info(`Starting scene detection for: ${videoPath}`);

      const sceneDetectCmd = `
        scenedetect --input "${videoPath}" --output "${outputDir}" \\
        detect-content --threshold 27.0 \\
        split-video --ffmpeg-copy
      `;

      exec(sceneDetectCmd, (error, stdout, stderr) => {
        this.isProcessing = false;
        
        if (error) {
          logger.error(`Scene detection failed: ${error.message}`);
          reject(error);
          return;
        }

        logger.info('Scene detection completed successfully');
        resolve(this.processSceneResults(outputDir, clipCount));
      });
    });
  }

  async createManualClips(videoPath, outputDir, clipCount) {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(videoPath, (err, metadata) => {
        if (err) {
          reject(err);
          return;
        }

        const duration = metadata.format.duration;
        const clipDuration = duration / clipCount;
        const clips = [];

        const processNextClip = (index) => {
          if (index >= clipCount) {
            resolve(clips);
            return;
          }

          const start = index * clipDuration;
          const end = Math.min((index + 1) * clipDuration, duration);
          const outputName = getUniqueClipName(`manual_clip_${index + 1}`);
          const outputPath = path.join(outputDir, `${outputName}.mp4`);

          logger.info(`Creating clip ${index + 1}/${clipCount}: ${start}s to ${end}s`);

          ffmpeg(videoPath)
            .setStartTime(start)
            .setDuration(end - start)
            .output(outputPath)
            .outputOptions([
              '-c:v libx264',
              '-preset fast',
              '-crf 23',
              '-c:a aac',
              '-b:a 128k',
              '-movflags +faststart'
            ])
            .on('end', () => {
              clips.push(outputPath);
              processNextClip(index + 1);
            })
            .on('error', (err) => {
              logger.error(`Error creating clip ${index + 1}: ${err.message}`);
              reject(err);
            })
            .run();
        };

        processNextClip(0);
      });
    });
  }

  async extractImportantClips(videoPath, outputDir, maxClips = 5) {
    try {
      // Use Python for advanced scene detection if available
      const { PythonShell } = require('python-shell');
      
      return new Promise((resolve, reject) => {
        const options = {
          mode: 'text',
          pythonPath: process.env.PYTHON_PATH || 'python',
          scriptPath: path.join(__dirname, 'python_scripts'),
          args: [videoPath, outputDir, maxClips.toString()]
        };

        PythonShell.run('advanced_scene_detection.py', options, (err, results) => {
          if (err) {
            logger.warn('Python scene detection failed, falling back to FFmpeg');
            this.createManualClips(videoPath, outputDir, maxClips)
              .then(resolve)
              .catch(reject);
            return;
          }

          const clips = results.filter(result => 
            result.includes('.mp4') || result.includes('.mov')
          );
          
          resolve(clips);
        });
      });
    } catch (error) {
      logger.warn('Python integration not available, using FFmpeg only');
      return this.createManualClips(videoPath, outputDir, maxClips);
    }
  }

  async processVideo(videoPath, options = {}) {
    const {
      outputDir = path.join(process.cwd(), 'clips'),
      maxClips = 5,
      quality = 'high'
    } = options;

    try {
      logger.info(`Processing video: ${videoPath}`);
      logger.info(`Output directory: ${outputDir}`);
      logger.info(`Max clips: ${maxClips}`);
      logger.info(`Quality: ${quality}`);

      // Ensure output directory exists
      const fs = require('fs');
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      // Try to detect important scenes
      let clips;
      
      try {
        clips = await this.detectScenes(videoPath, outputDir, maxClips);
      } catch (sceneError) {
        logger.warn('Scene detection failed, falling back to manual clipping');
        clips = await this.createManualClips(videoPath, outputDir, maxClips);
      }

      logger.info(`Processing completed. Created ${clips.length} clips`);
      return clips;

    } catch (error) {
      logger.error(`Video processing failed: ${error.message}`);
      throw error;
    }
  }
}

module.exports = new VideoProcessor();