import { Link } from 'react-router'
import type { Product } from '../types/product'
import './productCard.css'

type ProductCardProps = {
  product: Product
}

const collectionLabels = {
  essencia: 'Essência',
  promessa: 'Promessa',
  luz: 'Luz',
  graca: 'Graça',
  raizes: 'Raízes',
  infantil: 'Infantil',
}

function ProductCard({ product }: ProductCardProps) {
  const hasMultipleImages = (product.imageCount ?? 1) > 1

  const imageLinkLabel = hasMultipleImages
    ? `Ver ${product.name}, com ${product.imageCount} fotos`
    : `Ver ${product.name}`

  return (
    <article className="product-card">
      <Link
        to={`/produto/${product.slug}`}
        className="product-card-image-link"
        aria-label={imageLinkLabel}
      >
        <img
          className="product-card-image"
          src={product.image}
          alt={product.imageAlt}
          loading="lazy"
          decoding="async"
        />

        {hasMultipleImages && (
          <span
            className="product-card-gallery-icon"
            aria-hidden="true"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              focusable="false"
            >
              <rect x="7" y="7" width="14" height="13" rx="1.5" />
              <path d="M17 7V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h3" />
            </svg>
          </span>
        )}
      </Link>

      <div className="product-card-content">
        <p className="product-card-collection">
          {collectionLabels[product.collection]}
        </p>

        <h2 className="product-card-title">
          <Link
            to={`/produto/${product.slug}`}
            className="product-card-name-link"
          >
            {product.name}
          </Link>
        </h2>
      </div>
    </article>
  )
}

export default ProductCard