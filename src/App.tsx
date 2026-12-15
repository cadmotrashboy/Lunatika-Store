import { useEffect, useState } from 'react';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { RelicsCategories } from './components/RelicsCategories';
import { LaunchShelf } from './components/LaunchShelf';
import { Print3DShowcase } from './components/Print3DShowcase';
import { Footer } from './components/Footer';
import { StardustParallax } from './components/StardustParallax';
import { CartDrawer, type CartItem } from './components/CartDrawer';
import { SearchModal } from './components/SearchModal';
import { AuthModal } from './components/AuthModal';
import { ClientSanctuaryModal } from './components/ClientSanctuaryModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AdminApp } from './pages/admin/AdminApp';
import { useAuthStore } from './store/useAuthStore';
import type { CategoryRelic, Product } from './data/products';

export function App() {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [sanctuaryOpen, setSanctuaryOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<CategoryRelic['id'] | null>(
    null
  );

  const { user, initAuth } = useAuthStore();

  useEffect(() => {
    void initAuth();
  }, [initAuth]);

  const handleAddToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleUpdateQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === id
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemove = (id: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== id));
  };

  const handleSelectCategory = (category: CategoryRelic['id']) => {
    setActiveCategory(category);
    const shelf = document.getElementById('lancamentos');
    if (shelf) {
      shelf.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleOpenAccount = () => {
    if (user) {
      setSanctuaryOpen(true);
    } else {
      setAuthOpen(true);
    }
  };

  const totalCount = cart.reduce((acc, item) => acc + item.quantity, 0);

  const currentPath =
    typeof window !== 'undefined'
      ? window.location.pathname.replace(/\/+$/, '') || '/'
      : '/';

  const isAdminPath =
    currentPath === '/admin' ||
    currentPath.startsWith('/admin/') ||
    currentPath === '/mail';

  if (isAdminPath) {
    return (
      <ErrorBoundary>
        <AdminApp />
      </ErrorBoundary>
    );
  }

  return (
    <div className="relative min-h-screen bg-black text-[#F5F5DC]">
      {/* Overlay global de ruído / granulado estilo fanzine */}
      <div aria-hidden="true" className="grunge-noise-overlay" />

      <StardustParallax />

      <Header
        cartCount={totalCount}
        isAuthenticated={Boolean(user)}
        onOpenCart={() => setCartOpen(true)}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenAccount={handleOpenAccount}
      />

      <main>
        <HeroSection />
        <RelicsCategories onSelectCategory={handleSelectCategory} />
        <LaunchShelf
          activeCategory={activeCategory}
          onClearCategory={() => setActiveCategory(null)}
          onAddToCart={handleAddToCart}
        />
        <Print3DShowcase onAddToCart={handleAddToCart} />
      </main>

      <Footer />

      <CartDrawer
        open={cartOpen}
        items={cart}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemove={handleRemove}
        onRequireAuth={() => setAuthOpen(true)}
      />

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onAddToCart={handleAddToCart}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthSuccess={() => {
          setAuthOpen(false);
          setSanctuaryOpen(true);
        }}
      />

      <ClientSanctuaryModal
        open={sanctuaryOpen}
        onClose={() => setSanctuaryOpen(false)}
      />
    </div>
  );
}

export default App;
