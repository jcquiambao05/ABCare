import { createContext, useContext } from 'react';

export interface Preferences {
  fontSize: 'normal' | 'large' | 'xlarge';
  theme: 'light' | 'dark';
  sidebarCompact: boolean;
  defaultTab: 'directory' | 'queue' | 'calendar' | 'dashboard';
}

export const defaultPreferences: Preferences = {
  fontSize: 'normal',
  theme: 'light',
  sidebarCompact: false,
  defaultTab: 'directory',
};

export function getSmartDefaults(role: string | null): Partial<Preferences> {
  // Smart role-based defaults for first-time users
  if (role === 'admin') {
    return { defaultTab: 'queue' }; // Doctors land on queue
  }
  return { defaultTab: 'directory' }; // Staff land on directory
}

/** Accounts that saved the removed High contrast theme get Dark */
export const shownTheme = (saved: string): Preferences['theme'] => (saved === 'dark' || saved === 'high-contrast' ? 'dark' : 'light');

export function applyPreferences(prefs: Preferences) {
  const html = document.documentElement;

  // Font size — class-based so it cascades properly
  html.classList.remove('font-normal', 'font-large', 'font-xlarge');
  html.classList.add(`font-${prefs.fontSize}`);

  html.setAttribute('data-theme', shownTheme(prefs.theme));
}

export interface PreferencesContextValue {
  preferences: Preferences;
  updatePreferences: (patch: Partial<Preferences>) => Promise<void>;
}

export const PreferencesContext = createContext<PreferencesContextValue>({
  preferences: defaultPreferences,
  updatePreferences: async () => {},
});

export function usePreferences() {
  return useContext(PreferencesContext);
}
