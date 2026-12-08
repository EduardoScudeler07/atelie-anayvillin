import { useRef, useState } from 'react'
import type { ProductImage } from '../types/product'
import './productGallery.css'

type ProductGalleryProps = {
  images: ProductImage[]
  productName: string
}

function ProductGallery({
  images,
  productName,
}: ProductGalleryProps) {
  const [selected, setSelected] = useState(0)
  const touchStart = useRef<{ x: number; y: number } | null>(null)

  const currentIndex = selected < images.length ? selected : 0
  const currentImage = images[currentIndex]
  const hasMultipleImages = images.length > 1

  if (!currentImage) return null

  function move(direction: number) {
    setSelected(
      (current) =>
        (current + direction + images.length) % images.length,
    )
  }

  return (
    <section
      className="product-gallery"
      aria-label={`Fotos de ${productName}`}
      aria-roledescription="carrossel"
      onKeyDown={(event) => {
        if (!hasMultipleImages) return

        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          move(-1)
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          move(1)
        }
      }}
    >
      <div
        className="product-gallery-stage"
        onTouchStart={(event) => {
          if (event.touches.length !== 1) {
            touchStart.current = null
            return
          }

          const touch = event.touches[0]
          touchStart.current = {
            x: touch.clientX,
            y: touch.clientY,
          }
        }}
        onTouchEnd={(event) => {
          const start = touchStart.current
          touchStart.current = null

          if (!start || !hasMultipleImages) return

          const touch = event.changedTouches[0]
          if (!touch) return

          const horizontal = touch.clientX - start.x
          const vertical = touch.clientY - start.y

          if (
            Math.abs(horizontal) >= 50 &&
            Math.abs(horizontal) > Math.abs(vertical) * 1.5
          ) {
            move(horizontal < 0 ? 1 : -1)
          }
        }}
        onTouchCancel={() => {
          touchStart.current = null
        }}
      >
        <img
          key={`${currentIndex}-${currentImage.url}`}
          className="product-gallery-image"
          src={currentImage.url}
          alt={currentImage.alt}
          decoding="async"
          draggable={false}
        />

        {hasMultipleImages && (
          <>
            <button
              type="button"
              className="product-gallery-arrow product-gallery-arrow-previous"
              aria-label="Foto anterior"
              onClick={() => move(-1)}
            >
              <svg
                viewBox="0 0 24 24"
                width="24"
                height="24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                focusable="false"
              >
                <path d="m14 5-7 7 7 7" />
              </svg>
            </button>

            <button
              type="button"
              className="product-gallery-arrow product-gallery-arrow-next"
              aria-label="Próxima foto"
              onClick={() => move(1)}
            >
              <svg
                viewBox="0 0 24 24"
                width="24"
                height="24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                focusable="false"
              >
                <path d="m10 5 7 7-7 7" />
              </svg>
            </button>
          </>
        )}
      </div>

      {hasMultipleImages && (
        <>
          <div
            className="product-gallery-dots"
            role="group"
            aria-label="Selecionar foto"
          >
            {images.map((image, index) => (
              <button
                key={`${image.order}-${image.url}`}
                type="button"
                className="product-gallery-dot"
                aria-label={`Ver foto ${index + 1} de ${images.length}`}
                aria-pressed={currentIndex === index}
                onClick={() => setSelected(index)}
              >
                <span aria-hidden="true" />
              </button>
            ))}
          </div>

          <p
            className="product-gallery-announcement"
            role="status"
            aria-atomic="true"
          >
            Foto {currentIndex + 1} de {images.length}.
          </p>
        </>
      )}
    </section>
  )
}

export default ProductGallery