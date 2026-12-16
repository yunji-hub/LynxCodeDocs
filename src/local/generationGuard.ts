// Register only while generation is active; SPA navigation does not unload the page.
let activeTasks = 0;
const warnBeforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = '';
};
export function beginGeneration(): () => void {
    if (activeTasks++ === 0 && typeof window !== 'undefined') {
        window.addEventListener('beforeunload', warnBeforeUnload);
    }
    let finished = false;
    return () => {
        if (finished) return;
        finished = true;
        if (--activeTasks === 0 && typeof window !== 'undefined') {
            window.removeEventListener('beforeunload', warnBeforeUnload);
        }
    };
}
