const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

// --- DÉBUT DE LA CONFIGURATION FIREBASE ---
const { initializeApp } = require('firebase/app');
const { 
    getFirestore, collection, getDocs, getDoc, doc, addDoc, 
    updateDoc, deleteDoc, query, where, orderBy 
} = require('firebase/firestore');
const { getAuth, signInWithEmailAndPassword } = require('firebase/auth');

const firebaseConfig = {
  apiKey: "AIzaSyC4yXg53OtEp-WtDuBEj00IU-bychCn7W8",
  authDomain: "suivi-succession-app.firebaseapp.com",
  projectId: "suivi-succession-app",
  storageBucket: "suivi-succession-app.firebasestorage.app",
  messagingSenderId: "650957834558",
  appId: "1:650957834558:web:c8a5a7304c639b6aae846f"
};

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);
const auth = getAuth(firebaseApp);
let mainWindow;
// --- FIN DE LA CONFIGURATION FIREBASE ---

function createWindow () {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  mainWindow.loadFile('login.html');
}

const menuTemplate = [
    { label: 'Fichier', submenu: [ { role: 'quit', label: 'Quitter' } ] },
    { label: 'Affichage', submenu: [ { role: 'reload', label: 'Recharger' }, { type: 'separator' }, { role: 'toggledevtools', label: 'Outils de développement' } ] }
];
const menu = Menu.buildFromTemplate(menuTemplate);
Menu.setApplicationMenu(menu);

app.whenReady().then(() => {
    createWindow();
    autoUpdater.checkForUpdatesAndNotify();
});

app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.on('login', (event, { email, password }) => {
    signInWithEmailAndPassword(auth, email, password)
        .then((userCredential) => {
            mainWindow.loadFile('welcome.html', {
                query: { userEmail: userCredential.user.email }
            });
        })
        .catch((error) => {
            event.sender.send('login-result', { success: false, message: 'Email ou mot de passe incorrect.' });
        });
});

ipcMain.handle('get-dossiers', async () => {
    const q = query(collection(db, "dossiers"), orderBy("derniere_modification", "desc"));
    const querySnapshot = await getDocs(q);
    const dossiers = [];
    querySnapshot.forEach((doc) => {
        dossiers.push({ _id: doc.id, ...doc.data() });
    });
    return dossiers;
});

ipcMain.handle('get-dossier-details', async (event, dossierId) => {
    const dossierDocRef = doc(db, "dossiers", dossierId);
    const dossierDocSnap = await getDoc(dossierDocRef);

    if (!dossierDocSnap.exists()) {
        throw new Error("Dossier non trouvé");
    }
    
    const details = { dossier: dossierDocSnap.data() };

    const heritiersQuery = query(collection(db, "heritiers"), where("dossier_id", "==", dossierId));
    const heritiersSnapshot = await getDocs(heritiersQuery);
    details.heritiers = [];
    heritiersSnapshot.forEach((doc) => {
        details.heritiers.push({ _id: doc.id, ...doc.data() });
    });
    
    return details;
});

ipcMain.handle('save-data', async (event, { dossierId, data }) => {
    const now = new Date().toISOString();
    let dossierData = {};
    const heritiersRawData = {};

    for (const key in data) {
        if (key.startsWith('heritier_')) {
            heritiersRawData[key] = data[key];
        } else {
            dossierData[key] = data[key] ?? '';
        }
    }
    dossierData.derniere_modification = now;

    let finalDossierId = dossierId;

    if (dossierId === 'new') {
        const docRef = await addDoc(collection(db, "dossiers"), dossierData);
        finalDossierId = docRef.id;
    } else {
        const dossierDocRef = doc(db, "dossiers", dossierId);
        await updateDoc(dossierDocRef, dossierData);
    }

    const heritiersQuery = query(collection(db, "heritiers"), where("dossier_id", "==", finalDossierId));
    const oldHeritiersSnapshot = await getDocs(heritiersQuery);
    for (const docSnap of oldHeritiersSnapshot.docs) {
        await deleteDoc(doc(db, "heritiers", docSnap.id));
    }

    const heritiersToSave = {};
    for (const key in heritiersRawData) {
        const parts = key.split('_');
        const index = parts[1];
        if (!heritiersToSave[index]) {
            heritiersToSave[index] = { dossier_id: finalDossierId };
        }
        const fieldName = parts.slice(2).join('_'); 
        const finalFieldName = (fieldName === 'nom') ? 'nom_prenoms' : fieldName;
        heritiersToSave[index][finalFieldName] = heritiersRawData[key];
    }

    for (const index in heritiersToSave) {
        await addDoc(collection(db, "heritiers"), heritiersToSave[index]);
    }

    return { success: true, newDossierId: finalDossierId };
});

ipcMain.handle('delete-dossier', async (event, dossierId) => {
    const { response } = await dialog.showMessageBox({
        type: 'warning', buttons: ['Annuler', 'Supprimer'], defaultId: 0,
        title: 'Confirmation de suppression', message: 'Êtes-vous sûr de vouloir supprimer ce dossier ?',
        detail: 'Cette action est irréversible.'
    });

    if (response === 1) {
        await deleteDoc(doc(db, "dossiers", dossierId));
        const heritiersQuery = query(collection(db, "heritiers"), where("dossier_id", "==", dossierId));
        const oldHeritiersSnapshot = await getDocs(heritiersQuery);
        for (const docSnap of oldHeritiersSnapshot.docs) {
            await deleteDoc(doc(db, "heritiers", docSnap.id));
        }
        return { success: true };
    }
    return { success: false, cancelled: true };
});

ipcMain.handle('get-all-data-for-agenda', async () => {
    const querySnapshot = await getDocs(collection(db, "dossiers"));
    const allData = [];
    querySnapshot.forEach((doc) => {
        const dossier = doc.data();
        allData.push({
            type: 'Dossier',
            dossierId: doc.id,
            dossierName: dossier.info_nom_dossier || 'Dossier sans nom',
            user: dossier.info_notaire_clerc,
            data: dossier
        });
    });
    return allData;
});

ipcMain.on('navigate', (event, data) => { mainWindow.loadFile('index.html', { query: { dossierId: data.dossierId, user: data.user } }); });
ipcMain.on('go-to-welcome', (event) => { const userEmail = auth.currentUser.email; mainWindow.loadFile('welcome.html', { query: { userEmail } }); });
ipcMain.on('go-to-all-dossiers', (event) => { mainWindow.loadFile('dossiers.html'); });
ipcMain.on('go-to-agenda', (event) => { mainWindow.loadFile('agenda.html'); });
ipcMain.on('create-new-dossier', (event, user) => { mainWindow.loadFile('index.html', { query: { dossierId: 'new', user: user } }); });