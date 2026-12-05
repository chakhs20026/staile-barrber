import { useEffect, useState } from 'react';
import CustomerPortal from './components/CustomerPortal.tsx';
import AdminPortal from './components/AdminPortal.tsx';

function isAdminRoute(): boolean {
  return (
    window.location.hash.startsWith('#/admin') ||
    window.location.pathname === '/admin' ||
    window.location.pathname.endsWith('/admin')
  );
}

export default function App() {
  const [adminView, setAdminView] = useState<boolean>(() => isAdminRoute());

  useEffect(() => {
    const onRouteChange = () => {
      setAdminView(isAdminRoute());
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  const navigateTo = (toAdmin: boolean) => {
    if (toAdmin) {
      window.location.hash = '#/admin';
    } else {
      if (window.location.pathname.endsWith('/admin')) {
        const basePath = window.location.pathname.slice(0, -'/admin'.length) || '/';
        window.history.pushState({}, '', basePath);
      }
      if (window.location.hash) {
        window.history.pushState({}, '', window.location.pathname + window.location.search);
      }
    }
    setAdminView(toAdmin);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (adminView) {
    return <AdminPortal onBackToCustomer={() => navigateTo(false)} />;
  }

  return <CustomerPortal onOpenAdmin={() => navigateTo(true)} />;
}
