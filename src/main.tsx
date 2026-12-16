import { createRoot } from 'react-dom/client';
import { HelmetProvider } from 'react-helmet-async';
import { recoverInterruptedTasks } from '@/local/service';
import App from './App';
const root = createRoot(document.getElementById('root')!);
recoverInterruptedTasks().then(() => root.render(<HelmetProvider><App /></HelmetProvider>)).catch(error => {
 document.getElementById('root')!.textContent = `Unable to open local workspace: ${error.message}`;
});
