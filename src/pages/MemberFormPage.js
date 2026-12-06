import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert, Button, Card, Field, Input, PageHeader, Select, Spinner, Textarea } from '../components/ui';
import { Icon } from '../components/Icon';
import { errorMessage, supabase } from '../lib/supabase';
import { ageOn, useToday } from '../lib/today';
import { DOC_TYPES } from '../lib/types';
const EMPTY = {
    first_names: '', last_names: '', doc_type: 'CC', doc_number: '', phone: '', birth_date: '',
    notes: '', guardian_name: '', guardian_doc: '', guardian_phone: '', extra: {},
};
const clean = (s) => s.trim().replace(/\s+/g, ' ');
export default function MemberFormPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const today = useToday();
    const [form, setForm] = useState(id ? null : EMPTY);
    const [fields, setFields] = useState([]);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        supabase.from('member_custom_fields').select('*').eq('active', true).order('sort_order').order('label')
            .then(({ data }) => setFields(data ?? []));
        if (id) {
            supabase.from('members').select('*').eq('id', id).single().then(({ data, error }) => {
                if (error)
                    setError(errorMessage(error));
                else {
                    const m = data;
                    setForm({
                        first_names: m.first_names, last_names: m.last_names, doc_type: m.doc_type ?? 'CC', doc_number: m.doc_number ?? '',
                        phone: m.phone ?? '', birth_date: m.birth_date ?? '', notes: m.notes, guardian_name: m.guardian_name,
                        guardian_doc: m.guardian_doc, guardian_phone: m.guardian_phone, extra: m.extra ?? {},
                    });
                }
            });
        }
    }, [id]);
    if (!form)
        return error ? _jsx(Alert, { children: error }) : _jsx(Spinner, {});
    const set = (k, v) => setForm({ ...form, [k]: v });
    const setExtra = (fid, v) => setForm({ ...form, extra: { ...form.extra, [fid]: v } });
    const age = today && /^\d{4}-\d{2}-\d{2}$/.test(form.birth_date) ? ageOn(form.birth_date, today) : null;
    const isMinor = age !== null && age < 18;
    const minorNoGuardian = isMinor && !form.guardian_name.trim();
    async function submit(e) {
        e.preventDefault();
        if (!form)
            return;
        setError('');
        const f = {
            ...form,
            first_names: clean(form.first_names),
            last_names: clean(form.last_names),
            doc_number: form.doc_number.replace(/[\s.-]/g, '').toUpperCase(),
            phone: form.phone.replace(/\D/g, ''),
            notes: form.notes.trim(),
            guardian_name: clean(form.guardian_name),
            guardian_doc: clean(form.guardian_doc),
            guardian_phone: form.guardian_phone.replace(/\D/g, ''),
        };
        if (!f.first_names)
            return setError('Escribe los nombres.');
        if (f.doc_number && !/^[A-Z0-9]{3,20}$/.test(f.doc_number))
            return setError('El número de documento debe tener de 3 a 20 letras o números, sin espacios.');
        if (f.phone && !/^\d{10}$/.test(f.phone))
            return setError('El teléfono debe tener 10 dígitos.');
        if (f.birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(f.birth_date))
            return setError('Revisa la fecha de nacimiento.');
        if (today && f.birth_date && f.birth_date > today)
            return setError('La fecha de nacimiento no puede ser en el futuro.');
        if (age !== null && age > 110)
            return setError('Revisa la fecha de nacimiento.');
        if (f.guardian_phone && !/^\d{10}$/.test(f.guardian_phone))
            return setError('El teléfono del acudiente debe tener 10 dígitos.');
        // Solo se guardan los campos extra con valor.
        const extra = {};
        for (const [k, v] of Object.entries(f.extra)) {
            if (v === '' || v === null || v === undefined)
                continue;
            const def = fields.find((x) => x.id === k);
            if (def?.field_type === 'number') {
                const n = Number(v);
                if (!Number.isFinite(n))
                    return setError(`"${def.label}" debe ser un número.`);
                extra[k] = n;
            }
            else
                extra[k] = v;
        }
        setBusy(true);
        const row = {
            ...f, extra,
            doc_type: f.doc_number ? f.doc_type : null,
            doc_number: f.doc_number || null,
            phone: f.phone || null,
            birth_date: f.birth_date || null,
        };
        const res = id
            ? await supabase.from('members').update(row).eq('id', id).select('id').single()
            : await supabase.from('members').insert(row).select('id').single();
        setBusy(false);
        if (res.error) {
            if (/members_doc_unique|duplicate key/i.test(res.error.message)) {
                return setError('Ya existe un socio con ese tipo y número de documento. Búscalo en la lista de socios.');
            }
            return setError(errorMessage(res.error));
        }
        navigate(`/socios/${res.data.id}`, { replace: true });
    }
    return (_jsxs(_Fragment, { children: [_jsxs(Link, { to: id ? `/socios/${id}` : '/socios', className: "mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-silver", children: [_jsx(Icon, { name: "back", className: "h-4 w-4" }), " Volver"] }), _jsx(PageHeader, { title: id ? 'Editar socio' : 'Nuevo socio' }), _jsxs("form", { onSubmit: submit, className: "space-y-5", noValidate: true, children: [_jsxs(Card, { title: "Datos personales", children: [_jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: "Nombres", children: _jsx(Input, { value: form.first_names, onChange: (e) => set('first_names', e.target.value), autoFocus: !id, autoCapitalize: "words" }) }), _jsx(Field, { label: "Apellidos", children: _jsx(Input, { value: form.last_names, onChange: (e) => set('last_names', e.target.value), autoCapitalize: "words" }) }), _jsx(Field, { label: "Tipo de documento", children: _jsx(Select, { value: form.doc_type, onChange: (e) => set('doc_type', e.target.value), children: DOC_TYPES.map((d) => _jsx("option", { value: d.value, children: d.label }, d.value)) }) }), _jsx(Field, { label: "N\u00FAmero de documento (opcional por ahora)", children: _jsx(Input, { value: form.doc_number, onChange: (e) => set('doc_number', e.target.value), inputMode: form.doc_type === 'PA' || form.doc_type === 'PPT' ? 'text' : 'numeric' }) }), _jsx(Field, { label: "Tel\u00E9fono (WhatsApp)", hint: "10 d\u00EDgitos, sin +57. Opcional.", children: _jsx(Input, { value: form.phone, onChange: (e) => set('phone', e.target.value.replace(/\D/g, '').slice(0, 10)), inputMode: "tel" }) }), _jsx(Field, { label: "Fecha de nacimiento (opcional)", hint: age !== null && age >= 0 ? `${age} años` : undefined, children: _jsx(Input, { type: "date", value: form.birth_date, onChange: (e) => set('birth_date', e.target.value), max: today ?? undefined }) })] }), _jsx("div", { className: "mt-4", children: _jsx(Field, { label: "Observaciones (opcional)", children: _jsx(Textarea, { rows: 3, value: form.notes, onChange: (e) => set('notes', e.target.value) }) }) })] }), _jsxs(Card, { title: "Acudiente (opcional)", children: [minorNoGuardian && _jsx("div", { className: "mb-4", children: _jsx(Alert, { children: "Es menor de edad y no tiene acudiente registrado. Puedes guardar igual, pero se recomienda registrarlo." }) }), _jsxs("div", { className: "grid gap-4 sm:grid-cols-3", children: [_jsx(Field, { label: "Nombre", children: _jsx(Input, { value: form.guardian_name, onChange: (e) => set('guardian_name', e.target.value) }) }), _jsx(Field, { label: "Documento", children: _jsx(Input, { value: form.guardian_doc, onChange: (e) => set('guardian_doc', e.target.value) }) }), _jsx(Field, { label: "Tel\u00E9fono", children: _jsx(Input, { value: form.guardian_phone, onChange: (e) => set('guardian_phone', e.target.value.replace(/\D/g, '').slice(0, 10)), inputMode: "tel" }) })] })] }), fields.length > 0 && (_jsx(Card, { title: "Otros datos", children: _jsx("div", { className: "grid gap-4 sm:grid-cols-2", children: fields.map((cf) => _jsx(CustomInput, { field: cf, value: form.extra[cf.id] ?? null, onChange: (v) => setExtra(cf.id, v) }, cf.id)) }) })), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => navigate(id ? `/socios/${id}` : '/socios'), children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: id ? 'Guardar cambios' : 'Registrar socio' })] })] })] }));
}
function CustomInput({ field, value, onChange }) {
    if (field.field_type === 'boolean') {
        return (_jsx(Field, { label: field.label, children: _jsxs(Select, { value: value === true ? 'si' : value === false ? 'no' : '', onChange: (e) => onChange(e.target.value === '' ? null : e.target.value === 'si'), children: [_jsx("option", { value: "", children: "Sin dato" }), _jsx("option", { value: "si", children: "S\u00ED" }), _jsx("option", { value: "no", children: "No" })] }) }));
    }
    if (field.field_type === 'number') {
        return (_jsx(Field, { label: field.label, children: _jsx(Input, { value: value === null ? '' : String(value), inputMode: "decimal", onChange: (e) => onChange(e.target.value.replace(',', '.').replace(/[^\d.-]/g, '')) }) }));
    }
    return (_jsx(Field, { label: field.label, children: _jsx(Input, { type: field.field_type === 'date' ? 'date' : 'text', value: value === null ? '' : String(value), onChange: (e) => onChange(e.target.value) }) }));
}
