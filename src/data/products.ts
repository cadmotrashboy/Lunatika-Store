import catalogo from '../../backend/catalogo.json';

/** Preço sempre vem de backend/catalogo.json (fonte única, também usada pelo servidor). */
const preco = (id: keyof typeof catalogo.produtos): number => catalogo.produtos[id].preco;

export interface Product {
  id: string;
  name: string;
  subtitle: string;
  category: 'vestuario' | 'canecas' | 'esculturas';
  categoryLabel: string;
  price: number;
  originalPrice?: number;
  badge?: string;
  image: string;
  hoverImage: string;
  hoverHint: string;
  edition?: string;
}

export interface CategoryRelic {
  id: 'vestuario' | 'canecas' | 'esculturas';
  roman: string;
  title: string;
  subtitle: string;
  count: string;
  image: string;
}

export interface Print3DAngle {
  id: string;
  label: string;
  angle: string;
  detail: string;
  image: string;
}

export const CATEGORY_RELICS: CategoryRelic[] = [
  {
    id: 'vestuario',
    roman: 'I',
    title: 'Vestuário Obscuro',
    subtitle: 'Camisetas Heavyweight & Estampas Arcanas',
    count: '18 Relíquias',
    image: '/images/cat-vestuario.jpg',
  },
  {
    id: 'canecas',
    roman: 'II',
    title: 'Artefatos de Bebida',
    subtitle: 'Canecas Esculpidas em Cerâmica Negra',
    count: '12 Relíquias',
    image: '/images/cat-canecas.jpg',
  },
  {
    id: 'esculturas',
    roman: 'III',
    title: 'Esculturas Profanas',
    subtitle: 'Impressões 3D em Resina 8K Colecionável',
    count: '09 Relíquias',
    image: '/images/cat-esculturas.jpg',
  },
];

export const LAUNCH_PRODUCTS: Product[] = [
  {
    id: 'tee-corvo-arcano',
    name: 'Camiseta Corvo Arcano',
    subtitle: 'Algodão 280g • Estampa Prata Lunar',
    category: 'vestuario',
    categoryLabel: 'Vestuário Obscuro',
    price: preco('tee-corvo-arcano'),
    originalPrice: 199.9,
    badge: 'NOVO RITUAL',
    image: '/images/prod-tee-flat.jpg',
    hoverImage: '/images/prod-tee-model.jpg',
    hoverHint: 'Vista no corpo',
    edition: 'Edição Eclipse',
  },
  {
    id: 'caneca-sigilo-lunar',
    name: 'Caneca Sigilo Lunar',
    subtitle: 'Cerâmica Fosca 350ml • Relevo Gótico',
    category: 'canecas',
    categoryLabel: 'Artefatos de Bebida',
    price: preco('caneca-sigilo-lunar'),
    badge: 'MAIS INVOCADA',
    image: '/images/prod-mug-clean.jpg',
    hoverImage: '/images/prod-mug-steam.jpg',
    hoverHint: 'Vapor místico',
    edition: 'Lote Noturno',
  },
  {
    id: 'escultura-draco-obelisk',
    name: 'Draco do Obelisco Lunar',
    subtitle: 'Resina Fotopolímera 8K • 24cm',
    category: 'esculturas',
    categoryLabel: 'Esculturas Profanas',
    price: preco('escultura-draco-obelisk'),
    originalPrice: 449.9,
    badge: 'LIMITADA 50 UN.',
    image: '/images/print3d-front.jpg',
    hoverImage: '/images/print3d-macro.jpg',
    hoverHint: 'Detalhe Macro 8K',
    edition: 'Numerada à Mão',
  },
  {
    id: 'tee-eclipse-eterno',
    name: 'Camiseta Eclipse Eterno',
    subtitle: 'Modelagem Oversized • Tingimento Ônix',
    category: 'vestuario',
    categoryLabel: 'Vestuário Obscuro',
    price: preco('tee-eclipse-eterno'),
    image: '/images/prod-tee-flat.jpg',
    hoverImage: '/images/cat-vestuario.jpg',
    hoverHint: 'Vista no corpo',
    edition: 'Coleção Meia-Noite',
  },
  {
    id: 'caneca-calice-noite',
    name: 'Caneca Cálice da Noite',
    subtitle: 'Cerâmica Artesanal • Acabamento Prata',
    category: 'canecas',
    categoryLabel: 'Artefatos de Bebida',
    price: preco('caneca-calice-noite'),
    badge: 'EXCLUSIVA',
    image: '/images/prod-mug-clean.jpg',
    hoverImage: '/images/prod-mug-steam.jpg',
    hoverHint: 'Vapor místico',
    edition: 'Série Grimório',
  },
  {
    id: 'escultura-gargula-abismo',
    name: 'Busto Gárgula do Abismo',
    subtitle: 'Resina 8K • Pintura Dry-Brush Prata',
    category: 'esculturas',
    categoryLabel: 'Esculturas Profanas',
    price: preco('escultura-gargula-abismo'),
    image: '/images/cat-esculturas.jpg',
    hoverImage: '/images/print3d-side.jpg',
    hoverHint: 'Perfil Esculpido',
    edition: 'Edição de Colecionador',
  },
];

export const PRINT_3D_ANGLES: Print3DAngle[] = [
  {
    id: 'front',
    label: 'Vista Frontal',
    angle: '0° / 360°',
    detail: 'Silhueta imponente com asas abertas sobre o obelisco de quartzo negro.',
    image: '/images/print3d-front.jpg',
  },
  {
    id: 'side',
    label: 'Perfil Lateral',
    angle: '90°',
    detail: 'Curvatura dorsal, espinhos e cauda entrelaçada com precisão submilimétrica.',
    image: '/images/print3d-side.jpg',
  },
  {
    id: 'macro',
    label: 'Macro 8K Resina',
    angle: 'ZOOM 4x',
    detail: 'Camadas de 22 mícrons em resina fotopolímera com runas lunares entalhadas.',
    image: '/images/print3d-macro.jpg',
  },
];

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}
