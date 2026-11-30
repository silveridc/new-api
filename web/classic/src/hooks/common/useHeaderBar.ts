/*
Copyright (C) 2025 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

import { useState, useEffect, useContext, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserContext } from '../../context/User';
import { StatusContext } from '../../context/Status';
import { useSetTheme, useTheme, useActualTheme } from '../../context/Theme';
import { getLogo, getSystemName, API, showSuccess } from '../../helpers';
import { normalizeLanguage } from '../../i18n/language';
import { logout } from '../../helpers/authSession';
import type { HeaderNavModules } from '../../types/dashboard-hooks';
import { useIsMobile } from './useIsMobile';
import { useSidebarCollapsed } from './useSidebarCollapsed';
import { useMinimumLoadingTime } from './useMinimumLoadingTime';

export interface HeaderBarOptions {
  onMobileMenuToggle: () => void;
  drawerOpen: boolean;
}

export const useHeaderBar = ({
  onMobileMenuToggle,
  drawerOpen,
}: HeaderBarOptions) => {
  const { t, i18n } = useTranslation();
  const [userState, userDispatch] = useContext(UserContext);
  const [statusState] = useContext(StatusContext);
  const isMobile = useIsMobile();
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const [logoLoaded, setLogoLoaded] = useState(false);
  const navigate = useNavigate();
  const [currentLang, setCurrentLang] = useState(
    normalizeLanguage(i18n.language),
  );
  const location = useLocation();

  const loading = statusState?.status === undefined;
  const isLoading = useMinimumLoadingTime(loading, 200);

  const systemName = getSystemName();
  const logo = getLogo();
  const currentDate = new Date();
  const isNewYear = currentDate.getMonth() === 0 && currentDate.getDate() === 1;

  const isSelfUseMode = statusState?.status?.self_use_mode_enabled || false;
  const docsLink = statusState?.status?.docs_link || '';
  const isDemoSiteMode = statusState?.status?.demo_site_enabled || false;

  // 获取顶栏模块配置
  const headerNavModulesConfig = statusState?.status?.HeaderNavModules;

  // 使用useMemo确保headerNavModules正确响应statusState变化
  const headerNavModules = useMemo<HeaderNavModules | null>(() => {
    if (headerNavModulesConfig) {
      try {
        const parsed: unknown = JSON.parse(headerNavModulesConfig);
        if (
          parsed === null ||
          typeof parsed !== 'object' ||
          Array.isArray(parsed)
        )
          return null;
        const modules: HeaderNavModules = { ...parsed };

        // 处理向后兼容性：如果pricing是boolean，转换为对象格式
        if (typeof modules.pricing === 'boolean') {
          modules.pricing = {
            enabled: modules.pricing,
            requireAuth: false, // 默认不需要登录鉴权
          };
        }

        return modules;
      } catch (error) {
        console.error('解析顶栏模块配置失败:', error);
        return null;
      }
    }
    return null;
  }, [headerNavModulesConfig]);

  // 获取模型广场权限配置
  const pricingRequireAuth = useMemo(() => {
    if (headerNavModules?.pricing) {
      const pricing = headerNavModules.pricing;
      return typeof pricing === 'object' && pricing !== null
        ? Boolean('requireAuth' in pricing && pricing.requireAuth)
        : false; // 默认不需要登录
    }
    return false; // 默认不需要登录
  }, [headerNavModules]);

  // 新增：排行榜页鉴权配置（新版 rankings.requireAuth）
  const rankingsRequireAuth = useMemo(() => {
    if (headerNavModules?.rankings) {
      const rankings = headerNavModules.rankings;
      return typeof rankings === 'object' && rankings !== null
        ? 'requireAuth' in rankings && rankings.requireAuth === true
        : false;
    }
    return false; // 默认不需要登录
  }, [headerNavModules]);

  const isConsoleRoute = location.pathname.startsWith('/console');

  const theme = useTheme();
  const actualTheme = useActualTheme();
  const setTheme = useSetTheme();

  // Logo loading effect
  useEffect(() => {
    setLogoLoaded(false);
    if (!logo) return;
    const img = new Image();
    img.src = logo;
    img.onload = () => setLogoLoaded(true);
  }, [logo]);

  // Send theme to iframe
  useEffect(() => {
    try {
      const iframe = document.querySelector('iframe');
      const cw = iframe && iframe.contentWindow;
      if (cw) {
        cw.postMessage({ themeMode: actualTheme }, '*');
      }
    } catch {
      // Silently ignore cross-origin or access errors
    }
  }, [actualTheme]);

  // Language change effect
  useEffect(() => {
    const handleLanguageChanged = (lng: string) => {
      const normalizedLang = normalizeLanguage(lng);
      setCurrentLang(normalizedLang);
      try {
        const iframe = document.querySelector('iframe');
        const cw = iframe && iframe.contentWindow;
        if (cw) {
          cw.postMessage({ lang: normalizedLang }, '*');
        }
      } catch {
        // Silently ignore cross-origin or access errors
      }
    };

    i18n.on('languageChanged', handleLanguageChanged);
    return () => {
      i18n.off('languageChanged', handleLanguageChanged);
    };
  }, [i18n]);

  // Actions
  const logoutUser = useCallback(async () => {
    await logout();
    showSuccess(t('注销成功!'));
    userDispatch({ type: 'logout' });
    navigate('/login');
  }, [navigate, t, userDispatch]);

  const handleLanguageChange = useCallback(
    async (lang: string) => {
      // Change language immediately for responsive UX
      const previousLang = normalizeLanguage(i18n.language);
      void i18n.changeLanguage(lang);
      localStorage.setItem('i18nextLng', lang);

      // If user is logged in, save preference to backend
      if (userState?.user?.id) {
        try {
          const res = await API.put<{ success: boolean }>('/api/user/self', {
            language: lang,
          });
          if (res.data.success) {
            // Keep user preference and local cache in sync so route changes
            // don't reapply an older remembered language.
            let settings: Record<string, unknown> = {};
            if (userState?.user?.setting) {
              try {
                // Retain JSON.parse's existing coercion without claiming the result is typed.
                const parsed: unknown = JSON.parse(
                  userState.user.setting as string,
                );
                if (
                  parsed !== null &&
                  typeof parsed === 'object' &&
                  !Array.isArray(parsed)
                ) {
                  settings = { ...parsed };
                }
              } catch {
                settings = {};
              }
            }

            settings.language = lang;
            const nextUser = {
              ...userState.user,
              setting: JSON.stringify(settings),
            };

            userDispatch({
              type: 'login',
              payload: nextUser,
            });
            localStorage.setItem('user', JSON.stringify(nextUser));
          }
        } catch (error) {
          if (previousLang) {
            void i18n.changeLanguage(previousLang);
            localStorage.setItem('i18nextLng', previousLang);
          }
          console.error(
            'Failed to save language preference:',
            error instanceof Error ? error.message : 'Unknown error',
          );
        }
      }
    },
    [i18n, userState, userDispatch],
  );

  // zhaoyj add: 界面是全站部署决策，入口页分流由系统默认界面决定；个人菜单不再提供切换。
  const handleThemeToggle = useCallback(
    (newTheme: unknown) => {
      if (
        !newTheme ||
        (newTheme !== 'light' && newTheme !== 'dark' && newTheme !== 'auto')
      ) {
        return;
      }
      setTheme?.(newTheme);
    },
    [setTheme],
  );

  const handleMobileMenuToggle = useCallback(() => {
    if (isMobile) {
      onMobileMenuToggle();
    } else {
      toggleCollapsed();
    }
  }, [isMobile, onMobileMenuToggle, toggleCollapsed]);

  return {
    // State
    userState,
    statusState,
    isMobile,
    collapsed,
    logoLoaded,
    currentLang,
    location,
    isLoading,
    systemName,
    logo,
    isNewYear,
    isSelfUseMode,
    docsLink,
    isDemoSiteMode,
    isConsoleRoute,
    theme,
    drawerOpen,
    headerNavModules,
    pricingRequireAuth,
    rankingsRequireAuth,

    // Actions
    logout: logoutUser,
    handleLanguageChange,
    handleThemeToggle,
    handleMobileMenuToggle,
    navigate,
    t,
  };
};
