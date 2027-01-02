/**
 * The German words of the rules the workbench checks: the form rules and the
 * signatures.
 *
 * The words of the inspector groups that read a document and say what it
 * carries (§11.3, §11.5). They stand in their own table because the table of
 * the panels is full; the gate of the words (tests/ui/i18n.test.tsx) reads
 * this table beside the other two.
 */

/** The German words of the form rules and the signatures, by their English word. */
export const germanRules: Record<string, string> = {
  // — Form rules
  'Form rules': 'Formularregeln',
  Empty: 'Leer',
  Invalid: 'Ungültig',
  'Not run': 'Nicht gelaufen',
  Unsettled: 'Schwankend',
  Circle: 'Zirkelschluss',
  'This field must be filled in.': 'Dieses Feld muss ausgefüllt werden.',
  'The value must be greater than {min} and less than {max}.':
    'Der Wert muss größer als {min} und kleiner als {max} sein.',
  'The value must be greater than {min}.': 'Der Wert muss größer als {min} sein.',
  'The value must be less than {max}.': 'Der Wert muss kleiner als {max} sein.',
  'The field refuses this value.': 'Das Feld nimmt den Wert nicht an.',
  'The field refuses the value: "{hint}".': 'Das Feld nimmt den Wert nicht an: „{hint}“.',
  'The script of this field did not run: {reason}.': 'Das Skript dieses Feldes lief nicht: {reason}.',
  'The calculation gives another value on every run. The field keeps its value.':
    'Die Rechnung ergibt bei jedem Lauf einen anderen Wert. Das Feld behält seinen Wert.',
  'This field calculates in a circle with {names}.': 'Dieses Feld rechnet im Kreis mit {names}.',
  'Every field of the form is valid.': 'Alle Felder des Formulars sind in Ordnung.',
  'One field of the form was not read: the form names it in a shape the workbench does not read. It stays as the file draws it.':
    'Ein Feld des Formulars wurde nicht gelesen: Das Formular nennt es in einer Gestalt, die die Workbench nicht liest. Es bleibt, wie die Datei es zeichnet.',
  '{n} fields of the form were not read: the form holds more than the workbench reads, or names them in a shape it does not read. They stay as the file draws them.':
    '{n} Felder des Formulars wurden nicht gelesen: Das Formular hält mehr, als die Workbench liest, oder nennt sie in einer Gestalt, die sie nicht liest. Sie bleiben, wie die Datei sie zeichnet.',
  'Calculated by the form and not to be typed into: {names}.':
    'Vom Formular berechnet und nicht einzugeben: {names}.',
  Locate: 'Zeigen',

  // — Why a script did not run (§11.1): the sentences the sandbox throws, a gap
  // for what the script named. The gate of the words reads them where they stand.
  'the run took more than {budget} steps': 'Der Lauf brauchte mehr als {budget} Schritte',
  'the form took more than {budget} steps': 'Das Formular brauchte mehr als {budget} Schritte',
  'the form took longer than {limit} ms': 'Das Formular brauchte länger als {limit} ms',
  'the calls nest deeper than {depth}': 'Die Aufrufe sind tiefer als {depth} Ebenen verschachtelt',
  'the statements nest deeper than {depth}': 'Die Statements sind tiefer als {depth} Ebenen verschachtelt',
  'the operators nest deeper than {depth}': 'Die Operatoren sind tiefer als {depth} Ebenen verschachtelt',
  'a value nests deeper than {depth} brackets': 'Ein Wert ist tiefer als {depth} Klammern verschachtelt',
  'a chain of operators is longer than {limit}': 'Eine Kette von Operatoren ist länger als {limit}',
  'a chain of members is longer than {limit}': 'Eine Kette von Mitgliedern ist länger als {limit}',
  'the script is longer than {limit} signs': 'Das Skript ist länger als {limit} Zeichen',
  'the scripts of the form are longer than {limit} signs': 'Die Skripte des Formulars sind länger als {limit} Zeichen',
  'a string grew past {limit} signs': 'Eine Zeichenkette ist über {limit} Zeichen gewachsen',
  'an array of {count} places is too long': 'Ein Array von {count} Plätzen ist zu lang',
  'an array of {count} places is longer than {limit}': 'Ein Array von {count} Plätzen ist länger als {limit}',
  'util.printf writes at most {places} decimals and a text of {limit} signs':
    'util.printf schreibt höchstens {places} Dezimalstellen und einen Text aus {limit} Zeichen',
  'util.printf does not read its mask from "{mask}"': 'util.printf kann seine Maske ab „{mask}“ nicht lesen',
  'AFSimple_Calculate knows SUM, PRD, AVG, MIN and MAX, and not "{operation}"':
    'AFSimple_Calculate kennt SUM, PRD, AVG, MIN und MAX, nicht aber „{operation}“',
  'the script failed': 'Das Skript ist gescheitert',
  'the script failed in a way the sandbox did not foresee: {message}':
    'Das Skript ist auf eine Weise gescheitert, die die Sandbox nicht vorausgesehen hat: {message}',
  'it reads the circle of {names}': 'es liest ein Feld, das im Kreis mit {names} rechnet',
  'this value cannot be assigned': 'Dieser Wert lässt sich nicht zuweisen',
  '"{name}" is not declared': '„{name}“ ist nicht deklariert',
  '"{name}" is neither declared nor a root of the sandbox':
    '„{name}“ ist weder deklariert noch ein Objekt, das die Sandbox anbietet',
  '"{name}" is a word of the language and names no variable':
    '„{name}“ ist ein Wort der Sprache und benennt keine Variable',
  '"{name}" begins a statement and names no value': '„{name}“ beginnt ein Statement und benennt keinen Wert',
  '{root}.{member} is not part of the sandbox': '„{root}.{member}“ gehört nicht zur Sandbox',
  'the field "{name}" is not in the form': 'Das Feld „{name}“ steht nicht im Formular',
  'no member "{member}" is offered here': 'Hier wird kein Mitglied „{member}“ angeboten',
  'a field offers value, valueAsString and name, and not "{member}"':
    'Ein Feld bietet value, valueAsString und name an, nicht aber „{member}“',
  'the member "{member}" of {what} cannot be written in the sandbox':
    '{what}: Das Mitglied „{member}“ lässt sich in der Sandbox nicht schreiben',
  '{what} is not a function': '{what} ist keine Funktion',
  '{what} is not part of the subset': '{what} gehört nicht zur Teilmenge',
  '{what} has no member "{member}" in the sandbox': '{what} hat in der Sandbox kein Mitglied „{member}“',
  '{what} has no places in the sandbox': '{what} hat in der Sandbox keine Plätze',
  'the operator "{operator}" is not part of the subset': 'Der Operator „{operator}“ gehört nicht zur Teilmenge',
  'a regular expression is not part of the subset': 'Ein regulärer Ausdruck gehört nicht zur Teilmenge',
  'a template string is not part of the subset': 'Ein Template-String gehört nicht zur Teilmenge',
  'a function expression is not part of the subset': 'Ein Funktionsausdruck gehört nicht zur Teilmenge',
  'a sign the subset does not carry ({code})': 'Ein Zeichen, das die Teilmenge nicht kennt ({code})',
  'a string is not closed': 'Eine Zeichenkette ist nicht geschlossen',
  'an escape of a string is not closed': 'Eine Escape-Folge einer Zeichenkette ist nicht geschlossen',
  'a comment is not closed': 'Ein Kommentar ist nicht geschlossen',
  'a block is not closed': 'Ein Block ist nicht geschlossen',
  'a function has no name': 'Eine Funktion hat keinen Namen',
  'a number carries a letter at its end': 'Eine Zahl trägt am Ende einen Buchstaben',
  'a member was expected after the dot': 'Nach dem Punkt wurde ein Mitglied erwartet',
  'a name was expected and "{word}" stands there': 'Erwartet wurde ein Name, dort steht aber „{word}“',
  'a value was expected and "{word}" stands there': 'Erwartet wurde ein Wert, dort steht aber „{word}“',
  'a value was expected and the script ends': 'Erwartet wurde ein Wert, das Skript endet aber',
  '"{expected}" was expected and "{found}" stands there':
    'Erwartet wurde „{expected}“, dort steht aber „{found}“',
  'the end': 'das Ende',
  '"new" builds nothing of "{name}"': 'Mit „new“ lässt sich kein „{name}“ bauen',
  '"new" builds nothing here': 'Mit „new“ lässt sich hier nichts bauen',
  // What a value is, as the sandbox names it in a sentence.
  null: 'null',
  undefined: 'undefined',
  'an array': 'ein Array',
  'a function': 'eine Funktion',
  'the field "{name}"': 'das Feld „{name}“',
  'the number {value}': 'die Zahl {value}',
  'the string {value}': 'die Zeichenkette {value}',
  'the boolean {value}': 'der Wahrheitswert {value}',
  // What the subset refuses, by the word of the language.
  'an arrow function': 'eine Pfeilfunktion',
  'the exponent operator': 'der Potenzoperator',
  'a bit shift': 'eine Bitverschiebung',
  'a bit operator': 'ein Bitoperator',
  'a block-scoped declaration': 'eine blockbezogene Deklaration',
  'a constant': 'eine Konstante',
  'a class': 'eine Klasse',
  'a try statement': 'ein try-Statement',
  'a thrown error': 'ein geworfener Fehler',
  'a switch statement': 'ein switch-Statement',
  'a break': 'ein break',
  'a continue': 'ein continue',
  'a do loop': 'eine do-Schleife',
  'a deletion': 'eine Löschung',
  'an in operator': 'ein in-Operator',
  'an instanceof operator': 'ein instanceof-Operator',
  'the void operator': 'der void-Operator',
  'a with statement': 'ein with-Statement',
  'an import': 'ein import',
  'an export': 'ein export',
  'a debugger statement': 'ein debugger-Statement',
  'a generator': 'ein Generator',
  'an async function': 'eine async-Funktion',
  'an await': 'ein await',
  'a super': 'ein super',
  'a static member': 'ein statisches Mitglied',
  'an accessor': 'ein Accessor',

  // — Signatures (§11.5); the word "Signature" stands in the table of the panels
  Signatures: 'Signaturen',
  'Time stamp': 'Zeitstempel',
  Integrity: 'Integrität',
  'Signed bytes': 'Signierte Bytes',
  Token: 'Token',
  'Digest algorithm': 'Hash-Verfahren',
  'weak digest': 'schwaches Verfahren',
  Signer: 'Unterzeichner',
  Certificate: 'Zertifikat',
  'Issued by': 'Ausgestellt von',
  Validity: 'Gültigkeit',
  Key: 'Schlüssel',
  'Serial number': 'Seriennummer',
  'Certificate signatures': 'Zertifikatssignaturen',
  'Signed at': 'Signiert am',
  Reason: 'Grund',
  Location: 'Ort',
  'Stamped digest': 'Gestempelter Hash',
  Intact: 'Intakt',
  Broken: 'Verletzt',
  'Not checked': 'Nicht geprüft',
  'In time': 'Gültig',
  Expired: 'Abgelaufen',
  'Not yet valid': 'Noch nicht gültig',
  Unknown: 'Unbekannt',
  'Key not supported': 'Schlüssel nicht unterstützt',
  'RSA, {n} bits': 'RSA, {n} Bit',
  'EC, {curve}': 'EC, {curve}',
  '{from} – {to}': '{from} – {to}',
  'This browser offers no WebCrypto.': 'Dieser Browser bietet kein WebCrypto.',
  'The signature names no byte range.': 'Die Signatur nennt keinen ByteRange-Bereich.',
  'The byte range runs outside the file.': 'Der ByteRange-Bereich reicht über die Datei hinaus.',
  'The signature cannot be read.': 'Die Signatur lässt sich nicht lesen.',
  'The signature names digests by reference, which are not checked.':
    'Die Signatur nennt Hashes als Verweise; sie werden nicht geprüft.',
  'The digest is not known.': 'Das Hash-Verfahren ist nicht bekannt.',
  'This browser does not offer the digest.': 'Dieser Browser bietet das Hash-Verfahren nicht.',
  'The digest is too weak to be checked.': 'Das Hash-Verfahren ist zu schwach, um geprüft zu werden.',
  'The signature carries no certificate of its signer.': 'Die Signatur trägt kein Zertifikat ihres Unterzeichners.',
  'The signature signs something other than the document.': 'Die Signatur signiert etwas anderes als das Dokument.',
  'This kind of signature is not checked.': 'Diese Art von Signatur wird nicht geprüft.',
  'The algorithm is not checked.': 'Das Verfahren wird nicht geprüft.',
  'The digest matches, but the signature over it does not hold.':
    'Der Hash stimmt, aber die Signatur darüber ist verletzt.',
  'This browser does not support the key or its curve.':
    'Dieser Browser unterstützt den Schlüssel oder seine Kurve nicht.',
  'Self-signed. No trust list is asked.': 'Selbstsigniert. Keine Vertrauensliste wird gefragt.',
  'A chain of {n} certificates, ending in a certificate that is its own issuer.':
    'Eine Kette aus {n} Zertifikaten, endend in einem Zertifikat, das sein eigener Aussteller ist.',
  'A chain of {n} certificates. The issuer of its last one is not among them: {name}.':
    'Eine Kette aus {n} Zertifikaten. Der Aussteller des letzten fehlt: {name}.',
  '{n} bytes outside the byte range, sealed by no later signature.':
    '{n} Bytes außerhalb des ByteRange-Bereichs, von keiner späteren Signatur versiegelt.',
  '{n} bytes outside the byte range, sealed by {name}.':
    '{n} Bytes außerhalb des ByteRange-Bereichs, versiegelt von {name}.',
  'Checking the signatures...': 'Die Signaturen werden geprüft …',
  'The file could not be read. The signatures are not checked.':
    'Die Datei ließ sich nicht lesen. Die Signaturen sind nicht geprüft.',
  'The check compares bytes and verifies signatures with the keys the file carries. No trust list and no revocation list is asked.':
    'Die Prüfung vergleicht Bytes und verifiziert Signaturen mit den Schlüsseln aus der Datei. Keine Vertrauens- und keine Sperrliste wird gefragt.',
  'The signatures speak for the file as it was opened. The changes in the workbench are not in it.':
    'Die Signaturen gelten für die Datei, wie sie geöffnet wurde. Die Änderungen in der Werkbank stehen noch nicht in ihr.',
  'Placed marks and signatures': 'Platzierte Markierungen und Signaturen',
  'Placed mark': 'Platzierte Markierung',
  'Placed signature': 'Platzierte Signatur',
  'Signature {name}': 'Signatur {name}',
  'Text {name}': 'Text {name}',
  'Resize top-left corner': 'Ecke oben links skalieren',
  'Resize top-right corner': 'Ecke oben rechts skalieren',
  'Resize bottom-left corner': 'Ecke unten links skalieren',
  'Resize bottom-right corner': 'Ecke unten rechts skalieren',
  'Delete selected mark': 'Ausgewählte Markierung löschen',
};
