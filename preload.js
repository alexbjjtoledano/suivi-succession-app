const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  login: (credentials) => ipcRenderer.send('login', credentials),
  onLoginResult: (callback) => ipcRenderer.on('login-result', (_event, result) => callback(result)),
  reloadPageAfterSave: (data) => ipcRenderer.send('reload-page-after-save', data),
  getDossiers: () => ipcRenderer.invoke('get-dossiers'),
  getDossierDetails: (dossierId) => ipcRenderer.invoke('get-dossier-details', dossierId),
  navigate: (data) => ipcRenderer.send('navigate', data), 
  saveData: (data) => ipcRenderer.invoke('save-data', data),
  goToWelcome: () => ipcRenderer.send('go-to-welcome'),
  createNewDossier: (user) => ipcRenderer.send('create-new-dossier', user),
  deleteDossier: (dossierId) => ipcRenderer.invoke('delete-dossier', dossierId),
  goToAllDossiers: () => ipcRenderer.send('go-to-all-dossiers'),
  goToAgenda: () => ipcRenderer.send('go-to-agenda'),
  getAllDataForAgenda: () => ipcRenderer.invoke('get-all-data-for-agenda')
});