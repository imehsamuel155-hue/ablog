/**
 * Turn Urmi/admin delivery blobs into clean multi-line:
 * Username: ...
 * Password: ...
 */
function formatCredentialString(input) {
    if (input == null || input === '') return '';
    let s = typeof input === 'string' ? input : '';
    let extraLink = '';
    if (typeof input === 'object') {
        if (input.details != null) {
            s = String(input.details);
            extraLink = input.link || input.previewLink || input.deliveryLink || '';
        } else if (input.loginDetails != null) {
            s =
                typeof input.loginDetails === 'string'
                    ? input.loginDetails
                    : JSON.stringify(input.loginDetails);
            extraLink = input.link || input.previewLink || '';
        } else if (input.keys != null) {
            s = Array.isArray(input.keys) ? input.keys.join('\n') : String(input.keys);
        } else {
            try {
                s = JSON.stringify(input);
            } catch (_) {
                s = String(input);
            }
        }
    }
    s = String(s || '').trim();
    if (!s || s === '[object Object]') return extraLink ? 'Link: ' + extraLink : '';

    if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
        try {
            const obj = JSON.parse(s);
            if (obj && typeof obj === 'object') {
                if (obj.details != null) {
                    extraLink = extraLink || obj.link || '';
                    s = String(obj.details);
                } else if (obj.loginDetails != null) {
                    return formatCredentialString(obj);
                } else if (Array.isArray(obj)) {
                    return obj.map(formatCredentialString).filter(Boolean).join('\n\n');
                }
            }
        } catch (_) { }
    }

    s = s.replace(/\\t/g, '\t').replace(/\r\n/g, '\n');

    if (s.indexOf('\t') !== -1) {
        const parts = s
            .split('\t')
            .map((p) => p.trim())
            .filter((p) => p !== '');
        const lines = [];
        for (let i = 0; i < parts.length; i++) {
            const cur = parts[i];
            const next = parts[i + 1];
            const looksLabel =
                /^(username|user|uid|uid number|password|pass|email|e-mail|mail|phone|number|token|2fa|code|key|login|link)$/i.test(
                    cur
                ) ||
                (cur.length < 20 &&
                    next != null &&
                    !/^https?:\/\//i.test(cur) &&
                    !/@@/.test(cur) &&
                    cur.indexOf('@') === -1);
            if (looksLabel && next != null && !/^(username|user|password|pass|email|e-mail)$/i.test(next)) {
                let label = cur.replace(/[_/]+/g, ' ').replace(/\s+/g, ' ').trim();
                label = label.charAt(0).toUpperCase() + label.slice(1);
                if (/user|uid/i.test(label) && !/password/i.test(label)) {
                    label = /mail|email/i.test(label) ? 'Email' : /uid/i.test(label) ? 'UID' : 'Username';
                }
                if (/pass/i.test(label)) label = 'Password';
                if (/e-?mail|mail/i.test(label)) label = 'Email';
                if (/^2fa$|token|code/i.test(label)) label = '2FA';
                if (/^link$/i.test(label)) label = 'Link';
                const value = next;
                if (/^https?:\/\/2fa/i.test(value) || /2fa\.(live|auth)/i.test(value)) {
                    lines.push('2FA Link: ' + value);
                    if (parts[i + 2] && !/^(username|password|email)/i.test(parts[i + 2])) {
                        lines.push('2FA Code: ' + parts[i + 2]);
                        i += 1;
                    }
                } else if (/^https?:\/\//i.test(value)) {
                    lines.push('Link: ' + value);
                } else {
                    lines.push(label + ': ' + value);
                }
                i += 1;
            } else if (/^https?:\/\//i.test(cur)) {
                lines.push((/2fa/i.test(cur) ? '2FA Link: ' : 'Link: ') + cur);
                if (/2fa/i.test(cur) && next && !/^(username|password|email|link)/i.test(next) && !/^https?:\/\//i.test(next)) {
                    lines.push('2FA Code: ' + next);
                    i += 1;
                }
            } else {
                lines.push(cur);
            }
        }
        if (extraLink) lines.push('Link: ' + extraLink);
        return lines.join('\n');
    }

    if (/username\s*\//i.test(s) || /password\s*\//i.test(s)) {
        s = s.replace(/username\s*\//gi, 'Username: ');
        s = s.replace(/password\s*\//gi, '\nPassword: ');
        s = s.replace(/email\s*\//gi, '\nEmail: ');
        s = s.replace(/uid\s*number\s*\//gi, 'UID: ');
        s = s.replace(/uid\s*\//gi, 'UID: ');
    }

    s = s.replace(/[ \t]*\n[ \t]*/g, '\n').trim();
    if (extraLink && s.toLowerCase().indexOf(String(extraLink).toLowerCase()) === -1) {
        s += '\nLink: ' + extraLink;
    }
    return s;
}

module.exports = { formatCredentialString };
