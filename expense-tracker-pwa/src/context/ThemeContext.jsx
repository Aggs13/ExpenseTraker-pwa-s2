import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  SETTINGS_STORAGE_KEY,
  loadFromStorage,
  saveToStorage,
} from '../utils/storage';

const ThemeContext = createContext(null);

const LIGHT_THEME_COLOR = '#4f46e5';
const DARK_THEME_COLOR = '#0f172a';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function loadInitialDarkMode() {
  const stored = loadFromStorage(SETTINGS_STORAGE_KEY, {}, isPlainObject);
  return typeof stored.darkMode === 'boolean' ? stored.darkMode : false;
}

function applyThemeToDocument(isDarkMode) {
  const theme = isDarkMode ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', theme);

  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute('content', theme);
  }

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute(
      'content',
      isDarkMode ? DARK_THEME_COLOR : LIGHT_THEME_COLOR
    );
  }
}

export function ThemeProvider({ children }) {
  const [isDarkMode, setIsDarkMode] = useState(loadInitialDarkMode);

  useEffect(() => {
    applyThemeToDocument(isDarkMode);

    const stored = loadFromStorage(SETTINGS_STORAGE_KEY, {}, isPlainObject);
    saveToStorage(SETTINGS_STORAGE_KEY, {
      ...stored,
      darkMode: isDarkMode,
    });
  }, [isDarkMode]);

  const toggleDarkMode = useCallback(() => {
    setIsDarkMode((prev) => !prev);
  }, []);

  return (
    <ThemeContext.Provider
      value={{ isDarkMode, setDarkMode: setIsDarkMode, toggleDarkMode }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme debe usarse dentro de ThemeProvider');
  }
  return context;
}
