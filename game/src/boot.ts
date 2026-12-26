// The first of the two scripts of the game: the rules, the content, and the rival. Where there is no page (a Web Worker, a worker thread of Node) it is the
// rival's own thread. In a page it does nothing by itself: tools/build.ts lends its modules to the second script, src/ui/main.tsx, so that everything stands
// in the file once, and so that neither script keeps the page waiting for long.
if (typeof document === 'undefined') void import('./worker/main.ts');
