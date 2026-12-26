// The one script of the game. In a page it starts the interface, and anywhere else (a Web Worker, a worker thread of Node) it is the rival's own thread,
// so that the engine and the content stand in the file once. The build keeps the two behind these imports: only the one that is asked for ever runs.
if (typeof document === 'undefined') void import('./worker/main.ts');
else void import('./ui/main.tsx');
