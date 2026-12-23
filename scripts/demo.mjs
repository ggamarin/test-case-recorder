// Демо-стенд для примеров: npm run demo
import { serveDemo } from '../tests/server.mjs';

await serveDemo(4173);
console.log('Демо-стенд: http://localhost:4173, верный пароль super-secret-1. Остановить: Ctrl+C');
