import { useState } from 'react'
import { es } from '../i18n/es'
import { ApiError } from '../api/http'
import { isDevLoginEnabled } from '../config/runtime'
import type { CatalogItem } from '../api/types'

export const PAYMENT_TOKENS = ['tok_ok', 'tok_declined', 'tok_timeout'] as const
export type PaymentToken = (typeof PAYMENT_TOKENS)[number]

export interface PurchaseDialogProps {
  item: CatalogItem
  onPurchase: (itemId: string, paymentToken: string, idempotencyKey: string) => Promise<void>
  onClose: () => void
}

export function generateIdempotencyKey(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function mapPurchaseError(err: unknown, item: CatalogItem): string {
  if (err instanceof ApiError) {
    switch (err.status) {
      case 402:
        return es.shop.purchaseFailed
      case 409:
        return es.shop.alreadyOwned
      case 422:
        return es.shop.lockedItem.replace('{level}', String(item.unlockLevel ?? '?'))
      case 503:
        return es.shop.gatewayUnavailable
      default:
        return err.detail || es.errors.unknown
    }
  }
  return es.errors.unknown
}

export function PurchaseDialog({ item, onPurchase, onClose }: PurchaseDialogProps) {
  const DEV_LOGIN = isDevLoginEnabled()
  const [idempotencyKey] = useState(() => generateIdempotencyKey())
  const [paymentToken, setPaymentToken] = useState<PaymentToken | ''>(DEV_LOGIN ? 'tok_ok' : '')
  const [purchasing, setPurchasing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handlePurchase = async () => {
    setPurchasing(true)
    setError(null)
    try {
      await onPurchase(item.itemId, paymentToken, idempotencyKey)
      onClose()
    } catch (err) {
      setError(mapPurchaseError(err, item))
    } finally {
      setPurchasing(false)
    }
  }

  const formatPrice = (cents: number, currency: string): string =>
    `${(cents / 100).toFixed(2)} ${currency}`

  return (
    <div
      className="dialog-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-title"
    >
      <div className="dialog">
        <h2 id="purchase-title">{es.shop.purchaseTitle}</h2>
        <div className="purchase-item">
          <h3>{item.name}</h3>
          <p>
            {es.shop.price}: {formatPrice(item.priceCents, item.currency)}
          </p>
        </div>

        {DEV_LOGIN && (
          <label>
            {es.shop.paymentToken}
            <select
              value={paymentToken}
              onChange={(e) => setPaymentToken(e.target.value as PaymentToken)}
              disabled={purchasing}
            >
              {PAYMENT_TOKENS.map((token) => (
                <option key={token} value={token}>
                  {token}
                </option>
              ))}
            </select>
          </label>
        )}

        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}

        <div className="dialog-actions">
          <button type="button" onClick={onClose} disabled={purchasing}>
            {es.common.cancel}
          </button>
          <button
            type="button"
            onClick={() => void handlePurchase()}
            disabled={purchasing || !paymentToken}
          >
            {purchasing ? es.shop.purchasing : es.shop.buy}
          </button>
        </div>
      </div>
    </div>
  )
}