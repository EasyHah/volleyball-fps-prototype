import './styles.css';

import { SceneApp } from './app/SceneApp';

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('App root #app was not found.');
}

const sceneApp = new SceneApp(app);

sceneApp.start();

window.addEventListener('beforeunload', () => {
  sceneApp.dispose();
});
