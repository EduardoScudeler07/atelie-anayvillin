import { readDraftProductInput } from '../../server/admin/productInput.ts'
import { createDraftProduct } from '../../server/admin/createDraftProduct.ts'
import {
  changeProductStatus,
  type ProductStatusAction,
} from '../../server/admin/changeProductStatus.ts'

type Env = {
  DB: D1Database
}

function check(
  condition: boolean,
  message: string,
): asserts condition {
  if (!condition) throw new Error(message)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') {
      return new Response('Use POST.', {
        status: 405,
        headers: { Allow: 'POST' },
      })
    }

    const db = env.DB
    const suffix = crypto.randomUUID()
    const administratorId = `admin-infantil-${suffix}`
    const imageId = `imagem-infantil-${suffix}`
    const results: string[] = []

    let productId: string | null = null
    let temporarilyDisabled = false

    function readInput(material: string) {
      return readDraftProductInput(
        new Request('https://teste.example/api/admin/produtos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nome: `TESTE Infantil ${suffix}`,
            colecao_slug: 'infantil',
            material_slug: material,
            descricao: '',
          }),
        }),
      )
    }

    async function version() {
      check(productId !== null, 'Produto ainda não preparado.')

      const row = await db.prepare(`
        SELECT atualizado_em FROM produtos WHERE id = ?
      `).bind(productId).first<{ atualizado_em: string }>()

      check(row !== null, 'Produto de teste não encontrado.')
      return row.atualizado_em
    }

    async function change(action: ProductStatusAction) {
      check(productId !== null, 'Produto ainda não preparado.')

      return changeProductStatus(db, {
        productId,
        administratorId,
        expectedUpdatedAt: await version(),
        action,
      })
    }

    try {
      const collection = await db.prepare(`
        SELECT ativo FROM colecoes WHERE slug = 'infantil'
      `).first<{ ativo: number }>()

      check(
        collection?.ativo === 1,
        'Aplique a migração 0008 no banco isolado antes do teste.',
      )

      for (const material of ['perolas', 'madeira']) {
        const input = await readInput(material)

        check(
          !input.ok && input.response.status === 400,
          `Infantil aceitou o material ${material}.`,
        )
      }

      results.push('Infantil recusa Pérolas e Madeira.')

      const input = await readInput('cristais')
      check(input.ok, 'Infantil com Cristais foi recusada.')

      await db.prepare(`
        INSERT INTO administradores (
          id, nome, usuario, email_firebase, firebase_uid, ativo
        ) VALUES (?, ?, ?, ?, ?, 1)
      `).bind(
        administratorId,
        'Administrador fictício',
        `infantil.${suffix.replace(/-/g, '').slice(0, 20)}`,
        `${suffix}@example.invalid`,
        `firebase-${suffix}`,
      ).run()

      const created = await createDraftProduct(db, input.input)
      check(created.ok, 'Falha ao cadastrar o rascunho Infantil.')

      productId = created.product.id
      const originalSlug = created.product.slug

      check(
        created.product.status === 'rascunho',
        'Cadastro não permaneceu como rascunho.',
      )

      results.push('Infantil com Cristais é cadastrada como rascunho.')

      await db.prepare(`
        UPDATE produtos SET descricao = ? WHERE id = ?
      `).bind('Descrição exclusiva do teste isolado.', productId).run()

      check(
        await change('publicar') === null,
        'Publicação sem foto foi aceita.',
      )

      results.push('Publicação da Infantil sem foto recusada.')

      await db.prepare(`
        INSERT INTO produto_imagens (
          id, produto_id, cloudinary_public_id,
          url, texto_alternativo, ordem
        ) VALUES (?, ?, ?, ?, ?, 0)
      `).bind(
        imageId,
        productId,
        'essencia/terco-azul',
        'https://res.cloudinary.com/lbspaasm/image/upload/v1792939118/essencia/terco-azul.png',
        'Referência de imagem real para teste isolado',
      ).run()

      await db.prepare(`
        UPDATE produtos SET descricao = '' WHERE id = ?
      `).bind(productId).run()

      check(
        await change('publicar') === null,
        'Publicação sem descrição foi aceita.',
      )

      results.push('Publicação da Infantil sem descrição recusada.')

      await db.prepare(`
        UPDATE produtos
        SET
          descricao = ?,
          material_id = (
            SELECT id FROM materiais WHERE slug = 'perolas'
          )
        WHERE id = ?
      `).bind('Descrição exclusiva do teste isolado.', productId).run()

      check(
        await change('publicar') === null,
        'Regra de publicação aceitou Infantil com Pérolas.',
      )

      await db.prepare(`
        UPDATE produtos
        SET material_id = (
          SELECT id FROM materiais WHERE slug = 'cristais'
        )
        WHERE id = ?
      `).bind(productId).run()

      results.push(
        'Regra de publicação também recusa material incompatível.',
      )

      await db.prepare(`
        UPDATE colecoes SET ativo = 0 WHERE slug = 'infantil'
      `).run()

      temporarilyDisabled = true

      const unavailable = await createDraftProduct(db, input.input)

      check(
        !unavailable.ok,
        'Coleção desativada permitiu novo cadastro.',
      )

      check(
        await change('publicar') === null,
        'Coleção desativada permitiu publicação.',
      )

      await db.prepare(`
        UPDATE colecoes SET ativo = 1 WHERE slug = 'infantil'
      `).run()

      temporarilyDisabled = false

      results.push(
        'Coleção desativada impede cadastro e publicação.',
      )

      const oldVersion = await version()
      const published = await change('publicar')

      check(
        published?.status === 'publicado',
        'Infantil completa e válida não foi publicada.',
      )

      results.push('Infantil com Cristais, descrição e foto é publicada.')

      const stale = await changeProductStatus(db, {
        productId,
        administratorId,
        expectedUpdatedAt: oldVersion,
        action: 'arquivar',
      })

      check(stale === null, 'Versão antiga alterou a peça.')

      results.push('Versão antiga continua sendo recusada.')

      const archived = await change('arquivar')
      check(archived?.status === 'arquivado', 'Falha ao arquivar.')

      const draft = await change('voltar-rascunho')
      check(draft?.status === 'rascunho', 'Falha ao voltar a rascunho.')

      const preserved = await db.prepare(`
        SELECT p.slug, p.descricao, i.id AS imagem_id
        FROM produtos p
        JOIN produto_imagens i ON i.produto_id = p.id
        WHERE p.id = ? AND i.id = ?
      `).bind(productId, imageId).first<{
        slug: string
        descricao: string
        imagem_id: string
      }>()

      check(
        preserved?.slug === originalSlug &&
        preserved.descricao === 'Descrição exclusiva do teste isolado.' &&
        preserved.imagem_id === imageId,
        'Endereço, descrição ou foto não foram preservados.',
      )

      results.push(
        'Arquivamento e retorno a rascunho preservam os dados e a foto.',
      )

      return Response.json({
        passou: true,
        resultados: results,
      })
    } catch (error) {
      console.error('Falha no teste da Infantil:', error)

      return Response.json(
        { passou: false, erro: 'Confira o terminal do teste.' },
        { status: 500 },
      )
    } finally {
      if (temporarilyDisabled) {
        await db.prepare(`
          UPDATE colecoes SET ativo = 1 WHERE slug = 'infantil'
        `).run()
      }

      await db.prepare(`
        DELETE FROM produto_imagens WHERE id = ?
      `).bind(imageId).run()

      if (productId) {
        await db.prepare(`
          DELETE FROM produtos WHERE id = ?
        `).bind(productId).run()
      }

      await db.prepare(`
        DELETE FROM administradores WHERE id = ?
      `).bind(administratorId).run()
    }
  },
}