const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const logger = require('../shared/logger');
const youtubeDownloader = require('./youtube-downloader');
const videoProcessor = require('./video-processor');
const { machineIdSync } = require('node-machine-id');

// Handle multiple instances
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  return;
}

// Global references
let mainWindow;
let processingWindow;

// Environment setup
require('dotenv').config();

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, '../renderer/js/preload.js'),
      contextIsolation: true,
      enableRemoteModule: false,
      nodeIntegration: false
    },
    icon: path.join(__dirname, '../../assets/icons/icon.png')
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  // Development tools
  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Set up menu
  setupMenu();

  return mainWindow;
}

function createProcessingWindow() {
  processingWindow = new BrowserWindow({
    width: 600,
    height: 400,
    parent: mainWindow,
    modal: true,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  processingWindow.loadFile(path.join(__dirname, '../renderer/processing.html'));
  processingWindow.on('closed', () => {
    processingWindow = null;
  });

  return processingWindow;
}

function setupMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { 
          label: 'New Project', 
          accelerator: 'CmdOrCtrl+N',
          click: () => mainWindow.webContents.send('new-project')
        },
        { 
          label: 'Open Project', 
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            dialog.showOpenDialog(mainWindow, {
              properties: ['openDirectory']
            }).then(result => {
              if (!result.canceled) {
                mainWindow.webContents.send('open-project', result.filePaths[0]);
              }
            });
          }
        },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { 
          label: 'Toggle Developer Tools',
          accelerator: process.platform === 'darwin' ? 'Alt+Command+I' : 'Ctrl+Shift+I',
          click: () => mainWindow.webContents.toggleDevTools()
        },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Documentation',
          click: () => shell.openExternal('https://github.com/videoclipper-pro/docs')
        },
        {
          label: 'Report Issue',
          click: () => shell.openExternal('https://github.com/videoclipper-pro/issues')
        },
        { type: 'separator' },
        {
          label: 'About VideoClipper Pro',
          click: () => {
            const aboutInfo = `
              VideoClipper Pro v${app.getVersion()}
              Machine ID: ${machineIdSync()}
              Node.js: ${process.version}
              Electron: ${process.versions.electron}
              Chrome: ${process.versions.chrome}
              Platform: ${process.platform} ${process.arch}
            `;
            dialog.showMessageBox(mainWindow, {
              title: 'About',
              message: 'VideoClipper Pro',
              detail: aboutInfo,
              buttons: ['OK']
            });
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// IPC Handlers
ipcMain.handle('download-youtube-video', async (event, url, options) => {
  try {
    logger.info(`IPC: Download YouTube video - ${url}`);
    const result = await youtubeDownloader.downloadVideo(url, options);
    return { success: true, path: result };
  } catch (error) {
    logger.error(`IPC Error: ${error.message}`);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('process-video', async (event, videoPath, options) => {
  try {
    logger.info(`IPC: Process video - ${videoPath}`);
    
    if (processingWindow) {
      processingWindow.show();
    } else {
      processingWindow = createProcessingWindow();
      processingWindow.show();
    }

    const clips = await videoProcessor.processVideo(videoPath, options);
    
    setTimeout(() => {
      if (processingWindow) {
        processingWindow.close();
      }
    }, 1000);

    return { success: true, clips };
  } catch (error) {
    logger.error(`IPC Error: ${error.message}`);
    
    if (processingWindow) {
      processingWindow.close();
    }
    
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-video-info', async (event, url) => {
  try {
    const info = await youtubeDownloader.getVideoInfo(url);
    return { success: true, info };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('validate-youtube-url', async (event, url) => {
  try {
    const isValid = await youtubeDownloader.validateYouTubeUrl(url);
    return { success: true, isValid };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// App lifecycle
app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Handle crashes and unhandled rejections
process.on('uncaughtException', (error) => {
  logger.error(`Uncaught Exception: ${error.message}`);
  dialog.showErrorBox('Application Error', `An unexpected error occurred:\n${error.message}`);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error(`Unhandled Rejection at: ${promise}\nReason: ${reason}`);
});

logger.info('Application started successfully');
module.exports = { mainWindow };