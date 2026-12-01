import './styles.css';
import { definePterodactylExtension } from '@pterodactyl/sdk';
import OverviewPanel from './admin/OverviewPanel';
import DatabaseBackupCard from './databases/DatabaseBackupCard';
import ProfileSync from './ProfileSync';
import { restoreFileEditor } from './appearance';
import { applyLogo } from './branding';
import { restorePalette } from './palette';
import { parseSupportSettings, rememberSupportSettings } from './support';

export default definePterodactylExtension({
    setup({ screens, slots, views, config }) {
        applyLogo(String(config.logo ?? ''));
        restoreFileEditor();
        restorePalette();
        // The console prompt the administrator chose (Admin, Extensions, Gobia Core, Branding); the panel's console reads it.
        document.documentElement.dataset.gobiaConsolePrompt = String(config.console_prompt ?? '');
        // Admin, System, Support: its texts, and whether the theme's admin menu shows it.
        const support = parseSupportSettings(config);
        rememberSupportSettings(support);
        document.documentElement.dataset.gobiaSupport = support.show ? 'shown' : 'hidden';
        window.dispatchEvent(new Event('gobia:branding'));
        slots.register('nav.items.after', ProfileSync);
        slots.register('panel.overview.before', OverviewPanel);
        slots.register('server.databases.after', DatabaseBackupCard);
        screens.register('profile', () => import('./screens/ProfileScreen'));
        views.override('page.dashboard', { load: () => import('./dashboard/DashboardPage') });
        screens.register('access', () => import('./screens/AccessScreen'));
        screens.register('updates', () => import('./screens/UpdatesScreen'));
        screens.register('support', () => import('./screens/SupportScreen'));
        screens.register('appearance', () => import('./screens/AppearanceScreen'));
    },
});
