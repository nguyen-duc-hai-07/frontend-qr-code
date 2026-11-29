import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const SITE_ORIGIN = 'https://hoangancoffee.vn';
const DEFAULT_GA_MEASUREMENT_ID = 'G-0KCLBG5JGD';

interface RouteSeoMeta {
  title: string;
  robots: string;
  canonicalPath?: string;
}

function getRouteMeta(pathname: string): RouteSeoMeta {
  if (pathname === '/') {
    return {
      title: 'Hoàng An Coffee & Billiard - Menu Gọi Món & Đặt Ship | Kinh Môn, Hải Phòng',
      robots: 'index, follow',
      canonicalPath: '/',
    };
  }
  if (pathname.startsWith('/table/') || pathname.startsWith('/menu/')) {
    return {
      title: 'Thực Đơn Tại Bàn - Hoàng An Coffee & Billiard',
      robots: 'noindex, nofollow',
    };
  }
  if (pathname.startsWith('/track/')) {
    return {
      title: 'Theo Dõi Đơn Hàng - Hoàng An Coffee & Billiard',
      robots: 'noindex, nofollow',
    };
  }
  if (pathname === '/my-orders') {
    return {
      title: 'Đơn Hàng Của Tôi - Hoàng An Coffee & Billiard',
      robots: 'noindex, nofollow',
    };
  }
  if (pathname.startsWith('/admin')) {
    return {
      title: 'Quản Trị - Hoàng An Coffee & Billiard',
      robots: 'noindex, nofollow',
    };
  }
  if (pathname === '/login') {
    return {
      title: 'Đăng Nhập - Hoàng An Coffee & Billiard',
      robots: 'index, follow',
      canonicalPath: '/login',
    };
  }
  if (pathname === '/register') {
    return {
      title: 'Đăng Ký Tài Khoản - Hoàng An Coffee & Billiard',
      robots: 'index, follow',
      canonicalPath: '/register',
    };
  }
  return {
    title: 'Hoàng An Coffee & Billiard - Menu Gọi Món & Đặt Ship',
    robots: 'index, follow',
  };
}

function ensureGa4Loaded(measurementId: string): void {
  if (!measurementId || typeof document === 'undefined') return;
  if (typeof window.gtag === 'function') return;
  if (document.querySelector(`script[src*="id=${encodeURIComponent(measurementId)}"]`)) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', measurementId, { send_page_view: false });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  script.dataset.gaId = measurementId;
  document.head.appendChild(script);
}

/**
 * Cập nhật meta SEO (title, robots, canonical) và gửi page_view lên Google Analytics 4 khi chuyển trang trên production.
 */
export const RouteSeoAndAnalytics = (): null => {
  const { pathname, search } = useLocation();
  const gaMeasurementId = (import.meta.env.VITE_GA_MEASUREMENT_ID || DEFAULT_GA_MEASUREMENT_ID).trim();

  useEffect(() => {
    const meta = getRouteMeta(pathname);
    document.title = meta.title;

    const robotsTag = document.querySelector('meta[name="robots"]');
    if (robotsTag) {
      robotsTag.setAttribute('content', meta.robots);
    }

    const canonicalTag = document.querySelector('link[rel="canonical"]');
    if (canonicalTag && meta.canonicalPath) {
      canonicalTag.setAttribute('href', `${SITE_ORIGIN}${meta.canonicalPath}`);
    }
  }, [pathname]);

  useEffect(() => {
    if (!gaMeasurementId) return;
    // Không gửi lượt truy cập khi đang test trên localhost để số liệu production luôn chuẩn
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') return;

    ensureGa4Loaded(gaMeasurementId);
    window.gtag?.('event', 'page_view', {
      page_path: `${pathname}${search}`,
      page_title: document.title,
    });
  }, [gaMeasurementId, pathname, search]);

  return null;
};
