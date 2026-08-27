import React, { useState } from 'react';
import type { IssueRequest } from '@klefki-poc/contracts';
import { DEFAULT_ISSUE } from '@klefki-poc/contracts';
import styles from './CredentialIssueForm.module.css';

interface Props {
  disabled: boolean;
  onIssue: (req: IssueRequest) => void;
}

export const CredentialIssueForm: React.FC<Props> = ({ disabled, onIssue }) => {
  const [form, setForm] = useState<IssueRequest>({ ...DEFAULT_ISSUE });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onIssue(form);
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3 className={styles.title}>Custom Credential Issue</h3>
        <span className={styles.subtitle}>POST /credential/issue</span>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.row}>
          <div className={styles.field}>
            <label className={styles.label}>Template ID</label>
            <select
              className={styles.input}
              value={form.credentialTemplateId}
              onChange={(e) => setForm({ ...form, credentialTemplateId: e.target.value })}
              disabled={disabled}
            >
              <option value="tmpl-classic-diploma">tmpl-classic-diploma (Valid)</option>
              <option value="tmpl-workshop-cert">tmpl-workshop-cert (Valid)</option>
              <option value="tmpl-retired-badge">tmpl-retired-badge (Retired 409)</option>
              <option value="tmpl-unknown-xyz">tmpl-unknown-xyz (404)</option>
            </select>
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Holder Email</label>
            <input
              className={styles.input}
              type="text"
              value={form.holderEmail}
              onChange={(e) => setForm({ ...form, holderEmail: e.target.value })}
              placeholder="customer@example.com"
              disabled={disabled}
            />
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.field}>
            <label className={styles.label}>Amount (Issuance Fee)</label>
            <input
              className={styles.input}
              type="number"
              step="any"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })}
              placeholder="25.0"
              disabled={disabled}
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Notify Channel & Recipient</label>
            <div className={styles.split}>
              <select
                className={styles.input}
                value={form.notifyChannel}
                onChange={(e) => setForm({ ...form, notifyChannel: e.target.value })}
                disabled={disabled}
              >
                <option value="email">email</option>
                <option value="sms">sms</option>
              </select>
              <input
                className={styles.input}
                type="text"
                value={form.recipient}
                onChange={(e) => setForm({ ...form, recipient: e.target.value })}
                placeholder="recipient"
                disabled={disabled}
              />
            </div>
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.field}>
            <label className={styles.label}>Wallet Address / Target RPC</label>
            <input
              className={`${styles.input} mono`}
              type="text"
              value={form.walletAddress}
              onChange={(e) => setForm({ ...form, walletAddress: e.target.value })}
              placeholder="0x..."
              disabled={disabled}
            />
          </div>

          <div className={styles.fieldCheckbox}>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={form.mintVc === true}
                onChange={(e) => setForm({ ...form, mintVc: e.target.checked })}
                disabled={disabled}
              />
              <span>Mint On-Chain VC</span>
            </label>
            <input
              type="hidden"
              value={form.orderId}
            />
          </div>
        </div>

        <button type="submit" className={styles.submitBtn} disabled={disabled}>
          {disabled ? 'Issuing in Parallel...' : 'Dispatch POST /credential/issue'}
        </button>
      </form>
    </div>
  );
};
