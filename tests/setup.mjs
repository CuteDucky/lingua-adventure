// Подключает Three.js в Node так же, как это делает страница. Импортируйте первым.
import { createRequire } from 'node:module';
globalThis.THREE = createRequire(import.meta.url)('../vendor/three.min.js');
