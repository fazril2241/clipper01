const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const logger = require('../src/shared/logger');

class SetupManager {
  constructor() {
    this.requiredTools = [
      'ffmpeg',
      'python3',
      'yt-dlp'
    ];
    this.pythonDependencies = [
      'numpy',
      'opencv-python',
      'scenedetect',
      'moviepy',
      'pytube'
    ];
  }

  async runSetup() {
    try {
      logger.info('Starting application setup...');
      
      // Create necessary directories
      this.createDirectories();
      
      // Check and install system dependencies
      await this.checkSystemDependencies();
      
      // Install Python dependencies
      await this.installPythonDependencies();
      
      // Verify installations
      await this.verifyInstallations();
      
      // Generate configuration files
      this.generateConfigFiles();
      
      logger.info('✅ Setup completed successfully!');
      console.log('\n🎉 VideoClipper Pro has been successfully installed!');
      console.log('\nTo start the application, run:');
      console.log('npm start');
      
    } catch (error) {
      logger.error(`Setup failed: ${error.message}`);
      console.error('\n❌ Setup failed. Please check the logs for details.');
      process.exit(1);
    }
  }

  createDirectories() {
    const dirs = [
      'downloads',
      'clips',
      'logs',
      'temp',
      'src/main/python_scripts'
    ];

    dirs.forEach(dir => {
      const dirPath = path.join(process.cwd(), dir);
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
        logger.info(`Created directory: ${dir}`);
      }
    });
  }

  async checkSystemDependencies() {
    for (const tool of this.requiredTools) {
      try {
        const result = execSync(`${tool} --version`, { 
          stdio: 'pipe',
          encoding: 'utf8'
        });
        
        const version = result.split('\n')[0].trim();
        logger.info(`✅ ${tool} found: ${version}`);
        
      } catch (error) {
        logger.warn(`❌ ${tool} not found. Attempting to install...`);
        await this.installDependency(tool);
      }
    }
  }

  async installDependency(tool) {
    try {
      switch (tool) {
        case 'ffmpeg':
          if (process.platform === 'win32') {
            logger.info('Installing FFmpeg on Windows...');
            execSync('winget install ffmpeg', { stdio: 'inherit' });
          } else if (process.platform === 'darwin') {
            logger.info('Installing FFmpeg on macOS...');
            execSync('brew install ffmpeg', { stdio: 'inherit' });
          } else {
            logger.info('Installing FFmpeg on Linux...');
            execSync('sudo apt-get update && sudo apt-get install -y ffmpeg', { stdio: 'inherit' });
          }
          break;
          
        case 'python3':
          logger.warn('Python 3 is required. Please install it manually from https://python.org');
          throw new Error('Python 3 installation required');
          
        case 'yt-dlp':
          logger.info('Installing yt-dlp...');
          execSync('pip install --upgrade yt-dlp', { stdio: 'inherit' });
          break;
          
        default:
          logger.warn(`No installation method for ${tool}`);
      }
      
      logger.info(`✅ ${tool} installed successfully`);
      
    } catch (error) {
      logger.error(`Failed to install ${tool}: ${error.message}`);
      throw error;
    }
  }

  async installPythonDependencies() {
    try {
      logger.info('Installing Python dependencies...');
      
      for (const dep of this.pythonDependencies) {
        try {
          logger.info(`Installing ${dep}...`);
          execSync(`pip install --upgrade ${dep}`, {
            stdio: 'inherit',
            encoding: 'utf8'
          });
          logger.info(`✅ ${dep} installed successfully`);
        } catch (error) {
          logger.warn(`⚠️ Failed to install ${dep}, continuing...`);
        }
      }
      
    } catch (error) {
      logger.error(`Python dependencies installation failed: ${error.message}`);
      throw error;
    }
  }

  async verifyInstallations() {
    logger.info('Verifying installations...');
    
    const verifications = [
      { cmd: 'ffmpeg -version', name: 'FFmpeg' },
      { cmd: 'python3 --version', name: 'Python 3' },
      { cmd: 'yt-dlp --version', name: 'yt-dlp' }
    ];
    
    for (const verify of verifications) {
      try {
        const result = execSync(verify.cmd, { 
          stdio: 'pipe', 
          encoding: 'utf8' 
        });
        logger.info(`✅ ${verify.name} verification passed`);
      } catch (error) {
        logger.error(`❌ ${verify.name} verification failed: ${error.message}`);
        throw new Error(`${verify.name} verification failed`);
      }
    }
  }

  generateConfigFiles() {
    const config = {
      ffmpeg: {
        presets: {
          high: ['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-c:a', 'aac', '-b:a', '192k'],
          medium: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-c:a', 'aac', '-b:a', '128k'],
          low: ['-c:v', 'libx264', '-preset', 'fast', '-crf', '28', '-c:a', 'aac', '-b:a', '96k']
        }
      },
      app: {
        defaultOutputDir: path.join(process.cwd(), 'clips'),
        maxConcurrentProcesses: 2,
        logLevel: 'info'
      }
    };
    
    fs.writeFileSync(
      path.join(process.cwd(), 'config', 'app-config.json'),
      JSON.stringify(config, null, 2)
    );
    
    logger.info('✅ Configuration files generated');
  }
}

// Run setup
const setup = new SetupManager();
setup.runSetup().catch(error => {
  console.error('Setup failed:', error.message);
  process.exit(1);
});