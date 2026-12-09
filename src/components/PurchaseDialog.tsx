import { useState } from 'react'
import { es } from '../i18n/es'
import type { CatalogItem } from '../api/types'

const DEV_LOGIN = import.meta.env.VITE_DEV_LOGIN === 'true'

export interface PurchaseDialogProps {
  item: CatalogItem
  onPurchase: (itemId: string, paymentToken: string, idempotencyKey: string) => Promise<void>
  onClose: () => void
}

function generateIdempotencyKey(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function PurchaseDialog({ item, onPurchase, onClose }: PurchaseDialogProps) {
  const [idempotencyKey] = useState(() => generateIdempotencyKey())
  const [paymentToken, setPaymentToken] = useState(DEV_LOGIN ? 'tok_ok' : '')
  const [purchasing, setPurchasing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handlePurchase = async () => {
    setPurchasing(true)
    setError(null)
    try {
      await onPurchase(item.itemId, paymentToken, idempotencyKey)
      onClose()
    } catch (err) {
      const status = (err as { status?: number })?.status
      let message: string = es.errors.unknown
      if (status === 402) {
        message = es.shop.purchaseFailed
      } else if (status === 409) {
        message = es.shop.alreadyOwned
      } else if (status === 422) {
        message = es.shop.lockedItem.replace('{level}', String(item.unlockLevel ?? '?'))
      } else if (status === 503) {
        message = es.shop.gatewayUnavailable
      }
      setError(message)
    } finally {
      setPurchasing(false)
    }
  }

  const formatPrice = (cents: number, currency: string): string => {
    return `${(cents / 100).toFixed(2)} ${currency}`
  }

  return (
    <div className="dialog-overlay" role="dialog" aria-modal="true" aria-labelledby="purchase-title">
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
              onChange={(e) => setPaymentToken(e.target.value)}
              disabled={purchasing}
            >
              <option value="tok_ok">tok_ok (éxito)</option>
              <option value="tok_declined">tok_declined (rechazado)</option>
              <option value="tok_timeout">tok_timeout (timeout)</option>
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
          <button type="button" onClick={handlePurchase} disabled={purchasing || !paymentToken}>
            {purchasing ? '…' : es.shop.buy}
          </button>
        </div>
      </div>
    </div>
  )
}