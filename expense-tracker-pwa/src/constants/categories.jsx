import { FaShoppingCart, FaCar, FaWifi, FaTag } from 'react-icons/fa';

export const CATEGORY_STYLES = {
  Comida: {
    Icon: FaShoppingCart,
    color: '#4CAF50',
    background: 'rgba(76, 175, 80, 0.14)',
  },
  Transporte: {
    Icon: FaCar,
    color: '#FF9800',
    background: 'rgba(255, 152, 0, 0.14)',
  },
  Servicios: {
    Icon: FaWifi,
    color: '#2196F3',
    background: 'rgba(33, 150, 243, 0.14)',
  },
};

export const DEFAULT_CATEGORY_STYLE = {
  Icon: FaTag,
  color: 'var(--badge-text, #555)',
  background: 'var(--badge-background, rgba(128, 128, 128, 0.14))',
};