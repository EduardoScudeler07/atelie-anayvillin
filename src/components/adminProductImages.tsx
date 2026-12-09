import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  getAdminImageGallery,
  manageAdminImage,
  uploadAdminImage,
  MAX_UPLOAD_BYTES,
  type AdminImageAction,
  type AdminImageGallery,
  type AdminProductImage,
} from '../services/adminImagesApi'
import { AdminSessionExpiredError } from '../services/adminProductsApi'
import './adminProductImages.css'

type Props = {
  productId: string
  productName: string
  canUpload: boolean
  onClose: () => void
}

type GalleryState =
  | { status: 'loading' }
  | { status: 'ready'; gallery: AdminImageGallery }
  | { status: 'error' }

function AdminProductImages({
  productId,
  productName,
  canUpload,
  onClose,
}: Props) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const operationRef = useRef(false)

  const [state, setState] = useState<GalleryState>({
    status: 'loading',
  })
  const [retry, setRetry] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const [alt, setAlt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [removal, setRemoval] = useState<AdminProductImage | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    getAdminImageGallery(productId, controller.signal)
      .then((gallery) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', gallery })
        }
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return

        if (cause instanceof AdminSessionExpiredError) {
          navigate('/admin/login', { replace: true })
          return
        }

        setState({ status: 'error' })
      })

    return () => controller.abort()
  }, [productId, retry, navigate])

  const canManage =
    canUpload &&
    state.status === 'ready' &&
    state.gallery.status === 'rascunho'

  function reloadGallery() {
    setRemoval(null)
    setState({ status: 'loading' })
    setRetry((current) => current + 1)
  }

  function handleFailure(cause: unknown) {
    setRemoval(null)

    if (cause instanceof AdminSessionExpiredError) {
      navigate('/admin/login', { replace: true })
      return
    }

    setNotice('')
    setError(
      cause instanceof Error
        ? `${cause.message} Recarregue as fotos antes de continuar.`
        : 'Não foi possível confirmar a operação. Recarregue as fotos.',
    )

    // Impede repetir uma operação cujo resultado não foi confirmado.
    setState({ status: 'error' })
  }

  function selectFile(selected: File | null) {
    setError('')
    setNotice('')

    if (
      selected &&
      (
        selected.size === 0 ||
        selected.size > MAX_UPLOAD_BYTES ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)
      )
    ) {
      setFile(null)
      setError('Selecione uma foto JPG, PNG ou WebP com até 5 MiB.')

      if (inputRef.current) {
        inputRef.current.value = ''
      }

      return
    }

    setFile(selected)
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (
      operationRef.current ||
      !file ||
      !canManage ||
      state.status !== 'ready'
    ) {
      return
    }

    operationRef.current = true
    setBusy(true)
    setError('')
    setNotice('')
    setRemoval(null)

    try {
      await uploadAdminImage(productId, file, alt)

      setFile(null)
      setAlt('')

      if (inputRef.current) {
        inputRef.current.value = ''
      }

      setNotice('Foto adicionada ao rascunho.')
      reloadGallery()
    } catch (cause) {
      handleFailure(cause)
    } finally {
      operationRef.current = false
      setBusy(false)
    }
  }

  async function handleImageAction(
    image: AdminProductImage,
    action: AdminImageAction,
  ) {
    if (
      operationRef.current ||
      !canManage ||
      state.status !== 'ready'
    ) {
      return
    }

    operationRef.current = true
    setBusy(true)
    setError('')
    setNotice('')

    try {
      await manageAdminImage(
        productId,
        image.id,
        action,
        state.gallery.updatedAt,
      )

      setNotice(
        action === 'definir-capa'
          ? 'Capa atualizada. Publique a peça quando terminar.'
          : 'Foto retirada da peça. O arquivo foi preservado no Cloudinary.',
      )

      reloadGallery()
    } catch (cause) {
      handleFailure(cause)
    } finally {
      operationRef.current = false
      setBusy(false)
    }
  }

  return (
    <section
      className="admin-images"
      aria-labelledby="admin-images-title"
    >
      <h3 id="admin-images-title">Fotos de {productName}</h3>

      <p className="admin-form-note">
        A capa aparece no catálogo e como primeira foto da galeria.
        Com uma única foto, ela é a capa automaticamente.
      </p>

      {state.status === 'loading' && (
        <p role="status">Carregando fotos…</p>
      )}

      {state.status === 'error' && (
        <>
          <p className="admin-error" role="alert">
            As fotos precisam ser recarregadas para continuar.
          </p>

          <button
            type="button"
            className="admin-button"
            disabled={busy}
            onClick={reloadGallery}
          >
            Recarregar fotos
          </button>
        </>
      )}

      {state.status === 'ready' && (
        <>
          {!canManage && (
            <p className="admin-form-note">
              Volte a peça para rascunho para adicionar, remover
              fotos ou escolher a capa.
            </p>
          )}

          {state.gallery.images.length === 0 ? (
            <p>
              Esta peça ainda não tem fotos. Adicione uma foto
              antes de publicar.
            </p>
          ) : (
            <ul className="admin-image-grid">
              {state.gallery.images.map((image, index) => (
                <li className="admin-image-card" key={image.id}>
                  <img
                    src={image.url}
                    alt={image.alt}
                    width="180"
                    height="180"
                    loading="lazy"
                    decoding="async"
                  />

                  {index === 0 && (
                    <span className="admin-image-cover">
                      Capa atual
                    </span>
                  )}

                  <p>{image.alt}</p>

                  {canManage && (
                    <div className="admin-image-actions">
                      {index !== 0 && (
                        <button
                          type="button"
                          className="admin-button"
                          disabled={busy || removal !== null}
                          onClick={() => {
                            void handleImageAction(image, 'definir-capa')
                          }}
                        >
                          Usar como capa
                        </button>
                      )}

                      <button
                        type="button"
                        className="admin-link-button"
                        disabled={busy || removal !== null}
                        onClick={() => {
                          setError('')
                          setNotice('')
                          setRemoval(image)
                        }}
                      >
                        Remover foto
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {canManage && removal && (
            <div className="admin-image-confirmation">
              <h4>Remover esta foto da peça?</h4>

              <p>{removal.alt}</p>

              <p>
                O arquivo será preservado no Cloudinary.
                Para voltar a usá-lo no painel, será necessário
                enviá-lo novamente.
              </p>

              {state.gallery.images.length === 1 ? (
                <p>
                  Esta é a última foto. A peça ficará sem capa
                  e não poderá ser publicada até receber outra imagem.
                </p>
              ) : state.gallery.images[0]?.id === removal.id ? (
                <p>
                  Esta é a capa atual. A próxima foto da lista
                  será usada como capa automaticamente.
                </p>
              ) : null}

              <div className="admin-image-actions">
                <button
                  type="button"
                  className="admin-button"
                  disabled={busy}
                  onClick={() => {
                    void handleImageAction(removal, 'remover')
                  }}
                >
                  {busy ? 'Salvando…' : 'Confirmar remoção'}
                </button>

                <button
                  type="button"
                  className="admin-link-button"
                  disabled={busy}
                  onClick={() => setRemoval(null)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {canManage && !removal && (
            <form
              method="post"
              encType="multipart/form-data"
              className="admin-image-upload"
              onSubmit={handleUpload}
            >
              <h4>Adicionar foto</h4>

              <fieldset disabled={busy}>
                <div className="admin-field">
                  <label htmlFor="product-photo">
                    Foto JPG, PNG ou WebP — até 5 MiB
                  </label>

                  <input
                    ref={inputRef}
                    id="product-photo"
                    name="foto"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    required
                    onChange={(event) => {
                      selectFile(event.target.files?.[0] ?? null)
                    }}
                  />

                  {file && (
                    <p className="admin-form-count">
                      {file.name} ·{' '}
                      {(file.size / (1024 * 1024)).toFixed(2)} MiB
                    </p>
                  )}
                </div>

                <div className="admin-field">
                  <label htmlFor="product-photo-alt">
                    Descrição da imagem
                  </label>

                  <textarea
                    id="product-photo-alt"
                    name="texto_alternativo"
                    rows={3}
                    maxLength={240}
                    required
                    value={alt}
                    onChange={(event) => setAlt(event.target.value)}
                    aria-describedby="product-photo-alt-help"
                  />

                  <p
                    id="product-photo-alt-help"
                    className="admin-form-count"
                  >
                    Descreva a cor, o material e os detalhes visíveis.
                  </p>
                </div>

                <button
                  type="submit"
                  className="admin-button"
                  disabled={busy || !file || !alt.trim()}
                >
                  {busy ? 'Salvando…' : 'Enviar foto'}
                </button>
              </fieldset>
            </form>
          )}
        </>
      )}

      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}

      {notice && (
        <p className="admin-success" role="status">
          {notice}
        </p>
      )}

      <div className="admin-images-footer">
        <button
          type="button"
          className="admin-link-button"
          disabled={busy}
          onClick={onClose}
        >
          Voltar às peças
        </button>
      </div>
    </section>
  )
}

export default AdminProductImages