import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { es } from '../i18n/es'
import { Pagination } from '../components/Pagination'
import { PurchaseDialog } from '../components/PurchaseDialog'
import { Toasts, useToasts } from '../components/Toasts'
import { ApiError } from '../api/http'
import type { ShopApi } from '../api/shop'
import type { CatalogItem, ItemType } from '../api/types'

const PAGE_SIZE = 20
const TYPES: ItemType[] = ['SKIN', 'EMOTE', 'BATTLE_PASS']

export interface ShopProps {
  shopApi: ShopApi
}

export function Shop({ shopApi }: ShopProps) {
  const queryClient = useQueryClient()
  const { toasts, addToast, removeToast } = useToasts()
  const [page, setPage] = useState(0)
  const [type, setType] = useState<ItemType | undefined>(undefined)
  const [purchaseItem, setPurchaseItem] = useState<CatalogItem | null>(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['shop', 'catalog', page, type],
    queryFn: () => shopApi.getCatalog(page, PAGE_SIZE, type)
  })

  const handlePurchase = async (
    itemId: string,
    paymentToken: string,
    idempotencyKey: string
  ) => {
    await shopApi.purchase({ itemId, paymentMethodToken: paymentToken }, idempotencyKey)
    await queryClient.invalidateQueries({ queryKey: ['shop', 'catalog'] })
    await queryClient.invalidateQueries({ queryKey: ['shop', 'inventory'] })
    addToast('success', es.shop.purchaseSuccess)
  }

  const formatPrice = (cents: number, currency: string): string =>
    `${(cents / 100).toFixed(2)} ${currency}`

  if (isLoading) {
    return (
      <div className="page" role="status" aria-live="polite">
        {es.common.loading}
      </div>
    )
  }

  if (error) {
    const message = error instanceof ApiError && error.detail ? error.detail : es.errors.unknown
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {message}
        </div>
      </div>
    )
  }

  return (
    <div className="page shop-page">
      <h1>{es.shop.title}</h1>

      <div className="shop-filter">
        <label>
          {es.shop.filterType}
          <select
            value={type ?? ''}
            onChange={(e) => {
              setType(e.target.value ? (e.target.value as ItemType) : undefined)
              setPage(0)
            }}
          >
            <option value="">{es.shop.allTypes}</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>

      {data && data.items.length === 0 ? (
        <p>{es.common.empty}</p>
      ) : (
        <>
          <div className="catalog-grid">
            {data?.items.map((item) => (
              <div key={item.itemId} className="catalog-item">
                <h3>{item.name}</h3>
                <p className="item-type">{item.type}</p>
                <p className="item-rarity">{item.rarity}</p>
                <p className="item-price">{formatPrice(item.priceCents, item.currency)}</p>

                {item.owned ? (
                  <span className="badge badge-owned">{es.shop.owned}</span>
                ) : item.unlockLevel !== null ? (
                  <span className="badge badge-locked">
                    {es.shop.unlockLevel.replace('{level}', String(item.unlockLevel))}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPurchaseItem(item)}
                    className="btn-primary"
                  >
                    {es.shop.buy}
                  </button>
                )}
              </div>
            ))}
          </div>

          {data && (
            <Pagination
              page={data.page}
              size={data.size}
              total={data.total}
              onChange={setPage}
            />
          )}
        </>
      )}

      {purchaseItem && (
        <PurchaseDialog
          item={purchaseItem}
          onPurchase={handlePurchase}
          onClose={() => setPurchaseItem(null)}
        />
      )}

      <Toasts toasts={toasts} onRemove={removeToast} />
    </div>
  )
}