import { requireAdmin } from '../../../../../server/auth/requireAdmin.ts'
import { validateAdminRequest } from '../../../../../server/auth/adminRequest.ts'
import { manageProductImage } from '../../../../../server/admin/manageProductImages.ts'

type Env = {
  DB: D1Database
  ADMIN_ORIGIN: string
}

type ProductRow = {
  status: 'rascunho' | 'publicado' | 'arquivado'
  atualizado_em: string
}

type ImageRow = {
  id: string
  url: string
  texto_alternativo: string
  ordem: number
}

type ImageAction = {
  acao: 'definir-capa' | 'remover'
  imagem_id: string
}

function json(
  payload: Record<string, unknown>,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return Response.json(payload, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  })
}

async function readAction(
  request: Request,
): Promise<ImageAction | Response> {
  if (!request.body) {
    return json({ erro: 'Informe a ação desejada.' }, 400)
  }

  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', {
    fatal: true,
    ignoreBOM: false,
  })

  let total = 0
  let text = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      total += value.byteLength

      if (total > 2048) {
        try {
          await reader.cancel()
        } catch {
          // O conteúdo continuará sendo recusado.
        }

        return json({ erro: 'Conteúdo muito grande.' }, 413)
      }

      text += decoder.decode(value, { stream: true })
    }

    text += decoder.decode()

    const payload: unknown = JSON.parse(text)

    if (
      typeof payload !== 'object' ||
      payload === null ||
      Array.isArray(payload)
    ) {
      return json({ erro: 'Ação inválida.' }, 400)
    }

    const data = payload as Record<string, unknown>
    const fields = Object.keys(data)

    if (
      fields.length !== 2 ||
      !Object.hasOwn(data, 'acao') ||
      !Object.hasOwn(data, 'imagem_id') ||
      (
        data.acao !== 'definir-capa' &&
        data.acao !== 'remover'
      ) ||
      typeof data.imagem_id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(data.imagem_id)
    ) {
      return json({ erro: 'Dados da ação inválidos.' }, 400)
    }

    return {
      acao: data.acao,
      imagem_id: data.imagem_id,
    }
  } catch {
    return json({ erro: 'Não foi possível ler a ação.' }, 400)
  } finally {
    reader.releaseLock()
  }
}

export const onRequest: PagesFunction<Env> = async ({
  request,
  env,
  params,
}) => {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return json(
      { erro: 'Método não permitido.' },
      405,
      { Allow: 'GET, POST' },
    )
  }

  try {
    if (!env.DB || !env.ADMIN_ORIGIN) {
      return json(
        { erro: 'Serviço temporariamente indisponível.' },
        503,
      )
    }

    if (request.method === 'POST') {
      const rejected = validateAdminRequest(
        request,
        env.ADMIN_ORIGIN,
      )

      if (rejected) return rejected
    }

    const authorization = await requireAdmin(request, env)
    if (!authorization.ok) return authorization.response

    const id = params.id

    if (
      typeof id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(id)
    ) {
      return json({ erro: 'Identificador inválido.' }, 400)
    }

    if (request.method === 'GET') {
      const results = await env.DB.batch<ProductRow | ImageRow>([
        env.DB.prepare(`
          SELECT status, atualizado_em
          FROM produtos
          WHERE id = ?
        `).bind(id),

        env.DB.prepare(`
          SELECT id, url, texto_alternativo, ordem
          FROM produto_imagens
          WHERE produto_id = ?
          ORDER BY ordem, id
        `).bind(id),
      ])

      const product = results[0].results[0] as
        | ProductRow
        | undefined

      if (!product) {
        return json({ erro: 'Peça não encontrada.' }, 404)
      }

      return json({
        status: product.status,
        atualizado_em: product.atualizado_em,
        imagens: results[1].results,
      })
    }

    const version = request.headers.get('If-Match')

    if (!version) {
      return json(
        { erro: 'Recarregue as fotos antes de confirmar.' },
        428,
      )
    }

    if (
      !/^"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z"$/.test(
        version,
      )
    ) {
      return json({ erro: 'Versão da peça inválida.' }, 400)
    }

    const body = await readAction(request)
    if (body instanceof Response) return body

    const updated = await manageProductImage(env.DB, {
      productId: id,
      imageId: body.imagem_id,
      administratorId: authorization.administrator.id,
      expectedVersion: version.slice(1, -1),
      action: body.acao,
    })

    if (!updated) {
      return json(
        {
          erro: 'A peça ou as fotos mudaram. Recarregue as fotos e confirme que a peça está em rascunho.',
        },
        409,
      )
    }

    return json({
      atualizado_em: updated.atualizado_em,
    })
  } catch {
    return json(
      {
        erro: 'Não foi possível confirmar a alteração. Recarregue as fotos antes de tentar novamente.',
      },
      503,
    )
  }
}