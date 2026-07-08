import './styles.css';

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('App root #app was not found.');
}

app.innerHTML = `
  <main class="loading-screen">
    <h1>Volleyball FPS Prototype</h1>
    <p>Scene scaffold ready.</p>
  </main>
`;
