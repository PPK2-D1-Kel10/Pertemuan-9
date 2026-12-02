import { useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AlertBanner, Button, Card, StatusBadge } from '@/components/UI';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import {
  acceptAllValidRows,
  computeBulkSummary,
  CSV_TEMPLATES,
  generateCsvTemplateContent,
  parseBulkCsvText,
  resetRowSelections,
  revalidateBulkRows,
  type BulkImportKind,
  type BulkPreviewRow,
} from '@/utils/csvBulkImport';

type BulkCsvImportPanelProps = {
  kind: BulkImportKind;
  title: string;
  subtitle: string;
  existingKeys: Set<string>;
  disabled?: boolean;
  disabledReason?: string;
  onConfirmImport: (acceptedRows: Record<string, string>[]) => Promise<string>;
};

export function BulkCsvImportPanel({
  kind,
  title,
  subtitle,
  existingKeys,
  disabled = false,
  disabledReason,
  onConfirmImport,
}: BulkCsvImportPanelProps) {
  const [rows, setRows] = useState<BulkPreviewRow[]>([]);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [parseError, setParseError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const templateMeta = CSV_TEMPLATES[kind];
  const summary = useMemo(() => computeBulkSummary(rows), [rows]);

  const handleDownloadTemplate = async () => {
    setFeedback(null);
    const csvText = generateCsvTemplateContent(kind);
    try {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', templateMeta.filename);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        setFeedback({ type: 'success', message: `Template ${templateMeta.filename} berhasil diunduh.` });
        return;
      }

      // Native Android/iOS via Expo FileSystem & Sharing
      const FileSystem = await import('expo-file-system/legacy');
      const Sharing = await import('expo-sharing');
      const targetUri = `${FileSystem.cacheDirectory || ''}${templateMeta.filename}`;
      await FileSystem.writeAsStringAsync(targetUri, csvText, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(targetUri, {
          mimeType: 'text/csv',
          dialogTitle: `Unduh ${templateMeta.filename}`,
        });
      }
      setFeedback({ type: 'success', message: `Template ${templateMeta.filename} siap disimpan.` });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Gagal mengunduh template CSV pada perangkat ini.',
      });
    }
  };

  const loadCsvString = (text: string) => {
    setParseError('');
    setFeedback(null);
    setEditingRowId(null);
    const { rows: parsed, parseError: err } = parseBulkCsvText(kind, text, existingKeys);
    if (err) {
      setRows([]);
      setParseError(err);
      return;
    }
    setRows(parsed);
    setFeedback({
      type: 'info',
      message: `${parsed.length} baris dibaca. Tinjau preview, perbaiki baris invalid bila perlu, lalu Accept sebelum menyimpan.`,
    });
  };

  const handleUploadFile = async () => {
    setParseError('');
    setFeedback(null);
    try {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.csv,text/csv';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          const text = await file.text();
          input.value = '';
          loadCsvString(text);
        };
        input.click();
        return;
      }

      const DocumentPicker = await import('expo-document-picker');
      const FileSystem = await import('expo-file-system/legacy');
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      const content = await FileSystem.readAsStringAsync(picked.assets[0].uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      loadCsvString(content);
    } catch (err: any) {
      setParseError(err?.message || 'Gagal membaca file CSV.');
    }
  };

  const handleRowDecision = (rowId: string, decision: 'accepted' | 'rejected') => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        if (decision === 'accepted' && !r.isValid) return r;
        return { ...r, decision };
      })
    );
  };

  const handleCellChange = (rowId: string, field: string, value: string) => {
    setRows((prev) => {
      const updated = prev.map((r) =>
        r.rowId === rowId ? { ...r, data: { ...r.data, [field]: value } } : r
      );
      return revalidateBulkRows(kind, updated, existingKeys);
    });
  };

  const handleConfirm = async () => {
    const acceptedValid = rows.filter((r) => r.decision === 'accepted' && r.isValid);
    if (!acceptedValid.length) {
      setFeedback({ type: 'error', message: 'Pilih minimal satu baris valid (Accept) sebelum konfirmasi import.' });
      return;
    }
    setImporting(true);
    setFeedback(null);
    try {
      const msg = await onConfirmImport(acceptedValid.map((r) => r.data));
      setFeedback({ type: 'success', message: msg });
      setRows([]);
      setEditingRowId(null);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Bulk import gagal disimpan.' });
    } finally {
      setImporting(false);
    }
  };

  return (
    <Card>
      <Text style={ds.cardTitle}>{title}</Text>
      <Text style={ds.small}>{subtitle}</Text>
      <Text style={ds.small}>
        Kolom wajib: <Text style={{ fontWeight: '700', color: academicTheme.text }}>{templateMeta.headers.join(', ')}</Text>
      </Text>

      {disabled && disabledReason ? <AlertBanner type="warning" message={disabledReason} /> : null}

      <View style={ds.wrap}>
        <Button label="Unduh Template CSV" variant="secondary" onPress={handleDownloadTemplate} />
        <Button label="Upload File CSV" onPress={handleUploadFile} disabled={disabled || importing} />
        <Button
          label={showPasteBox ? 'Tutup Input Teks CSV' : 'Tempel CSV Manual'}
          variant="secondary"
          onPress={() => setShowPasteBox((v) => !v)}
          disabled={disabled || importing}
        />
      </View>

      {showPasteBox ? (
        <View style={{ gap: 8 }}>
          <TextInput
            style={[ds.loginInput, styles.pasteArea]}
            multiline
            placeholder={`Tempel isi CSV (${templateMeta.headers.join(',')})...`}
            placeholderTextColor={academicTheme.textSecondary}
            value={pasteText}
            onChangeText={setPasteText}
          />
          <View style={ds.wrap}>
            <Button
              label="Muat Preview dari Teks"
              variant="secondary"
              onPress={() => {
                loadCsvString(pasteText);
                setShowPasteBox(false);
              }}
            />
            <Button
              label="Isi Contoh Template"
              variant="secondary"
              onPress={() => setPasteText(generateCsvTemplateContent(kind).replace(/^\uFEFF/, ''))}
            />
          </View>
        </View>
      ) : null}

      {parseError ? <AlertBanner type="error" message={parseError} /> : null}
      {feedback ? <AlertBanner type={feedback.type} message={feedback.message} /> : null}

      {rows.length > 0 ? (
        <View style={{ gap: 12 }}>
          <View style={ds.divider} />
          <Text style={[ds.cardTitle, { fontSize: 15 }]}>Preview Data CSV ({summary.total} baris)</Text>

          {/* Ringkasan valid, invalid, duplicate, accepted, rejected */}
          <View style={ds.wrap}>
            <StatusBadge status={`Valid: ${summary.valid}`} />
            <StatusBadge status={`Invalid: ${summary.invalid}`} />
            <StatusBadge status={`Duplikat: ${summary.duplicate}`} />
            <StatusBadge status={`Accepted: ${summary.accepted}`} />
            <StatusBadge status={`Rejected: ${summary.rejected}`} />
          </View>

          <View style={ds.wrap}>
            <Button
              label="Accept Semua Baris Valid"
              variant="success"
              onPress={() => setRows((prev) => acceptAllValidRows(prev))}
              disabled={summary.valid === 0 || importing}
            />
            <Button
              label="Reset Pilihan"
              variant="secondary"
              onPress={() => setRows((prev) => resetRowSelections(prev))}
              disabled={importing}
            />
            <Button
              label={`Konfirmasi Import (${summary.accepted})`}
              onPress={handleConfirm}
              loading={importing}
              disabled={disabled || summary.accepted === 0 || importing}
            />
          </View>

          <ScrollView style={styles.previewList} nestedScrollEnabled>
            <View style={{ gap: 10 }}>
              {rows.map((row) => {
                const isEditing = editingRowId === row.rowId;
                return (
                  <View
                    key={row.rowId}
                    style={[
                      styles.rowCard,
                      row.decision === 'accepted' && styles.rowAccepted,
                      row.decision === 'rejected' && styles.rowRejected,
                      !row.isValid && styles.rowInvalid,
                    ]}
                  >
                    <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                      <Text style={styles.rowHeader}>Baris #{row.rowNumber}</Text>
                      <View style={ds.wrap}>
                        <StatusBadge status={row.isValid ? 'Hadir' : 'Ditolak'} />
                        <Text style={ds.small}>
                          {row.decision === 'accepted'
                            ? 'Status: Accepted'
                            : row.decision === 'rejected'
                              ? 'Status: Denied'
                              : 'Status: Menunggu'}
                        </Text>
                      </View>
                    </View>

                    {isEditing ? (
                      <View style={{ gap: 8, marginTop: 6 }}>
                        {templateMeta.headers.map((field) => (
                          <View key={field} style={{ gap: 2 }}>
                            <Text style={ds.loginLabel}>{field}</Text>
                            <TextInput
                              style={[ds.loginInput, styles.cellInput]}
                              value={row.data[field] || ''}
                              onChangeText={(val) => handleCellChange(row.rowId, field, val)}
                              placeholder={`Isi ${field}`}
                              placeholderTextColor={academicTheme.textSecondary}
                            />
                          </View>
                        ))}
                      </View>
                    ) : (
                      <View style={{ gap: 2, marginTop: 4 }}>
                        {templateMeta.headers.map((field) => (
                          <Text key={field} style={ds.small}>
                            <Text style={{ fontWeight: '700', color: academicTheme.text }}>{field}: </Text>
                            {row.data[field] || '(kosong)'}
                          </Text>
                        ))}
                      </View>
                    )}

                    {row.errors.length > 0 ? (
                      <View style={styles.errBox}>
                        {row.errors.map((err, idx) => (
                          <Text key={idx} style={ds.errorText}>
                            • {err}
                          </Text>
                        ))}
                      </View>
                    ) : null}

                    <View style={[ds.wrap, { marginTop: 8 }]}>
                      <Button
                        label="Accept"
                        variant="success"
                        onPress={() => handleRowDecision(row.rowId, 'accepted')}
                        disabled={!row.isValid || importing}
                      />
                      <Button
                        label="Deny"
                        variant="danger"
                        onPress={() => handleRowDecision(row.rowId, 'rejected')}
                        disabled={importing}
                      />
                      <Button
                        label={isEditing ? 'Selesai Edit' : 'Edit / Perbaiki'}
                        variant="secondary"
                        onPress={() => setEditingRowId(isEditing ? null : row.rowId)}
                        disabled={importing}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  pasteArea: {
    minHeight: 110,
    borderWidth: 1,
    borderColor: academicTheme.borderStrong,
    borderRadius: 12,
    backgroundColor: academicTheme.surface,
    textAlignVertical: 'top',
  },
  previewList: {
    maxHeight: 420,
  },
  rowCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: academicTheme.border,
    backgroundColor: academicTheme.surfaceMuted,
    gap: 4,
  },
  rowAccepted: {
    borderColor: academicTheme.successBorder,
    backgroundColor: academicTheme.successSoft,
  },
  rowRejected: {
    opacity: 0.72,
    borderColor: academicTheme.borderStrong,
  },
  rowInvalid: {
    borderColor: academicTheme.errorBorder,
    backgroundColor: academicTheme.errorSoft,
  },
  rowHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: academicTheme.text,
  },
  cellInput: {
    borderWidth: 1,
    borderColor: academicTheme.borderStrong,
    borderRadius: 8,
    backgroundColor: academicTheme.surface,
    minHeight: 40,
    paddingHorizontal: 10,
  },
  errBox: {
    marginTop: 4,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: academicTheme.errorBorder,
  },
});
