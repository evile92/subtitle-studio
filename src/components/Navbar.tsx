'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  Globe,
  Sun,
  Moon,
  Monitor,
  Settings,
  ShieldCheck,
  History,
  FileEdit,
  Subtitles,
  Menu,
  X,
  Clock,
  Music,
} from 'lucide-react';
import { useApp, ThemeMode } from '@/context/AppContext';
import { ServerAIConfigState } from '@/lib/ai/types';

type NavView = 'dashboard' | 'progress' | 'workspace' | 'history' | 'sync' | 'songs';

interface NavbarProps {
  activeView: NavView;
  onNavigate: (view: NavView) => void;
  hasActiveJob: boolean;
  aiConfig: ServerAIConfigState | null;
  onOpenSettings: () => void;
  onOpenPrivacy: () => void;
}

export function Navbar({
  activeView,
  onNavigate,
  hasActiveJob,
  aiConfig,
  onOpenSettings,
  onOpenPrivacy,
}: NavbarProps) {
  const { uiLang, setUiLang, theme, setTheme, appName, t } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const cycleTheme = () => {
    const order: ThemeMode[] = ['dark', 'light', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;

  return (
    <header className="sticky top-0 z-40 w-full border-b border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
        {/* Brand Logo & Configurable Name */}
        <div className="flex items-center gap-3 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-2.5 text-start group focus:outline-none min-w-0"
          >
            <div className="w-8 h-8 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-1 flex items-center justify-center shrink-0 transition-colors group-hover:border-sky-500/60">
              <Image
                src="/icon.png"
                alt="Subtitle Studio Logo"
                width={24}
                height={24}
                priority
                className="w-6 h-6 object-contain"
              />
            </div>
            <div className="min-w-0 max-w-[180px] sm:max-w-xs md:max-w-[200px] lg:max-w-xs">
              <div className="font-bold text-sm sm:text-base tracking-tight text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
                <span className="truncate">{appName}</span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 hidden lg:block truncate leading-tight">
                {t.tagline}
              </p>
            </div>
          </button>
        </div>

        {/* Desktop Navigation */}
        <nav className="hidden md:flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeView === 'dashboard'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Subtitles className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="whitespace-nowrap">{t.nav.dashboard}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('songs')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeView === 'songs'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Music className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="whitespace-nowrap">{t.nav.songs}</span>
          </button>

          {hasActiveJob && (
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeView === 'workspace' || activeView === 'progress'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <FileEdit className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span className="whitespace-nowrap">{t.nav.workspace}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('history')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeView === 'history'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <History className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="whitespace-nowrap">{t.nav.history}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('sync')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeView === 'sync'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="whitespace-nowrap">{t.nav.sync}</span>
          </button>
        </nav>

        {/* Right Controls: AI Status, Language Switcher, Theme Switcher, Settings */}
        <div className="hidden md:flex items-center gap-1.5 shrink-0">
          {/* AI Engine Status Indicator */}
          <button
            type="button"
            onClick={onOpenSettings}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              aiConfig?.isConfigured
                ? 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300/80 dark:border-amber-800/70 hover:bg-amber-100/80 dark:hover:bg-amber-950/60'
            }`}
            title={aiConfig?.isConfigured ? `${aiConfig.provider.toUpperCase()} (${aiConfig.model})` : t.nav.aiMissing}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                aiConfig?.isConfigured ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {aiConfig?.isConfigured ? (
              <span className="font-mono tracking-tight">{aiConfig.provider.toUpperCase()}</span>
            ) : (
              <span>{t.nav.aiMissing}</span>
            )}
          </button>

          {/* Bilingual Interface Switcher (English LTR / Arabic RTL) */}
          <button
            type="button"
            onClick={() => setUiLang(uiLang === 'en' ? 'ar' : 'en')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800 transition-colors"
            title="Switch Interface Language (English / العربية)"
          >
            <Globe className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
            <span>{uiLang === 'en' ? 'العربية' : 'English'}</span>
          </button>

          {/* Theme Switcher (Dark / Light / System) */}
          <button
            type="button"
            onClick={cycleTheme}
            className="p-1.5 rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800 transition-colors"
            title={`Theme: ${theme.toUpperCase()}`}
            aria-label="Toggle theme"
          >
            <ThemeIcon className="w-4 h-4" strokeWidth={1.75} />
          </button>

          {/* Privacy Notice */}
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="p-1.5 rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800 transition-colors"
            title={t.nav.privacy}
            aria-label={t.nav.privacy}
          >
            <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
          </button>

          {/* Settings Button */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-1.5 rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800 transition-colors"
            title={t.nav.settings}
            aria-label={t.nav.settings}
          >
            <Settings className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Mobile Quick Controls & Menu Trigger */}
        <div className="flex md:hidden items-center gap-1.5">
          <button
            type="button"
            onClick={() => setUiLang(uiLang === 'en' ? 'ar' : 'en')}
            className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800"
          >
            {uiLang === 'en' ? 'عربي' : 'EN'}
          </button>
          <button
            type="button"
            onClick={cycleTheme}
            className="p-1.5 rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800"
            aria-label="Toggle theme"
          >
            <ThemeIcon className="w-4 h-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-1.5 rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800"
            aria-label="Open menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-3 space-y-1.5">
          <button
            type="button"
            onClick={() => {
              onNavigate('dashboard');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium ${
              activeView === 'dashboard'
                ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400'
                : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Subtitles className="w-4 h-4" strokeWidth={1.75} />
            <span>{t.nav.dashboard}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigate('songs');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium ${
              activeView === 'songs'
                ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400'
                : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Music className="w-4 h-4" strokeWidth={1.75} />
            <span>{t.nav.songs}</span>
          </button>

          {hasActiveJob && (
            <button
              type="button"
              onClick={() => {
                onNavigate('workspace');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium ${
                activeView === 'workspace' || activeView === 'progress'
                  ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400'
                  : 'text-zinc-700 dark:text-zinc-300'
              }`}
            >
              <FileEdit className="w-4 h-4" strokeWidth={1.75} />
              <span>{t.nav.workspace}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onNavigate('history');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium ${
              activeView === 'history'
                ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400'
                : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <History className="w-4 h-4" strokeWidth={1.75} />
            <span>{t.nav.history}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigate('sync');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium ${
              activeView === 'sync'
                ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400'
                : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Clock className="w-4 h-4" strokeWidth={1.75} />
            <span>{t.nav.sync}</span>
          </button>

          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-md text-sm font-medium bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200"
            >
              <span className="flex items-center gap-2">
                <Settings className="w-4 h-4" strokeWidth={1.75} />
                {t.nav.settings}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-mono">
                <span
                  className={`w-2 h-2 rounded-full ${
                    aiConfig?.isConfigured ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span>
                  {aiConfig?.isConfigured ? aiConfig.provider.toUpperCase() : t.nav.aiMissing}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenPrivacy();
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium text-zinc-600 dark:text-zinc-400"
            >
              <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
              <span>{t.nav.privacy}</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
