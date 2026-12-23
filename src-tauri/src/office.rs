//! Word processor documents (.odt and .docx), edited as plain text. Both are zip
//! files holding XML. Reading takes the text of each paragraph as a line; writing
//! makes a new document of plain paragraphs, so formatting does not survive a save.

use std::{
    io::{Cursor, Read, Write},
    path::Path,
};

use quick_xml::{events::Event, Reader};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};

/// Most XML unpacked from a document, as a small zip can hold an enormous file.
const MAX_XML: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Kind {
    Odt,
    Docx,
}

const ODT_MIME: &str = "application/vnd.oasis.opendocument.text";
const ODT_MANIFEST: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>"#;
const DOCX_TYPES: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"#;
const DOCX_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"#;

/// Which kind of document a path names, going by its extension. `None` is plain text.
pub(crate) fn kind(path: &Path) -> Option<Kind> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "odt" => Some(Kind::Odt),
        "docx" => Some(Kind::Docx),
        _ => None,
    }
}

type Archive<'a> = ZipArchive<Cursor<&'a [u8]>>;

/// The XML that holds the text.
fn main_xml(archive: &mut Archive, kind: Kind) -> Result<String, String> {
    let name = match kind {
        Kind::Odt => "content.xml".to_owned(),
        // Some versions of Word number it.
        Kind::Docx => archive
            .file_names()
            .flatten()
            .find(|n| n.starts_with("word/document") && n.ends_with(".xml"))
            .ok_or("the document has no text in it")?
            .into_owned(),
    };
    let file = archive.by_name(&name).map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take(MAX_XML + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_XML {
        return Err("the document is too large".into());
    }
    String::from_utf8(bytes).map_err(|_| "the document is damaged or password-protected".into())
}

fn open(bytes: &[u8]) -> Result<Archive<'_>, String> {
    ZipArchive::new(Cursor::new(bytes))
        .map_err(|_| "the document is damaged or password-protected".into())
}

/// The text of a document, with `\n` between paragraphs.
pub(crate) fn read(bytes: &[u8], kind: Kind) -> Result<String, String> {
    extract(&main_xml(&mut open(bytes)?, kind)?, kind)
}

/// True if saving `bytes` as plain paragraphs would lose something: it is anything
/// but a document as `write` makes it.
pub(crate) fn has_formatting(bytes: &[u8], kind: Kind) -> bool {
    let plain = || -> Result<bool, String> {
        let mut archive = open(bytes)?;
        let xml = main_xml(&mut archive, kind)?;
        Ok(archive.len() == 3 && to_xml(&extract(&xml, kind)?, kind)? == xml)
    };
    !plain().unwrap_or(false)
}

/// Makes a document of plain paragraphs, one for each line.
pub(crate) fn write(text: &str, kind: Kind) -> Result<Vec<u8>, String> {
    let xml = to_xml(text, kind)?;
    let parts = match kind {
        // The type comes first and uncompressed, so that programs can recognize the file.
        Kind::Odt => [
            ("mimetype", ODT_MIME),
            ("META-INF/manifest.xml", ODT_MANIFEST),
            ("content.xml", &xml),
        ],
        Kind::Docx => [
            ("[Content_Types].xml", DOCX_TYPES),
            ("_rels/.rels", DOCX_RELS),
            ("word/document.xml", &xml),
        ],
    };
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, contents) in parts {
        let method = match name {
            "mimetype" => CompressionMethod::Stored,
            _ => CompressionMethod::Deflated,
        };
        // A fixed time, so that the same text always gives the same bytes.
        let options = SimpleFileOptions::default()
            .compression_method(method)
            .last_modified_time(zip::DateTime::default());
        zip.start_file(name, options).map_err(|e| e.to_string())?;
        zip.write_all(contents.as_bytes()).map_err(|e| e.to_string())?;
    }
    Ok(zip.finish().map_err(|e| e.to_string())?.into_inner())
}

/// What a paragraph's XML says besides plain characters.
enum Piece {
    Tab,
    Break,
    Spaces(usize),
    Text(String),
}

/// Elements whose text is not part of what the document shows.
fn is_hidden(name: &str) -> bool {
    matches!(
        name,
        "office:annotation" | "text:tracked-changes" | "text:note" | "text:ruby-text" | "svg:title" | "svg:desc"
        // Properties hold tab stops, and a fallback repeats what comes before it.
        | "w:pPr" | "w:rPr" | "w:moveFrom" | "mc:Fallback"
    )
}

/// A paragraph being read. They nest, as a text box sits inside one.
struct Open {
    line: usize,
    /// More white space here means nothing (.odt only).
    after_space: bool,
}

fn extract(xml: &str, kind: Kind) -> Result<String, String> {
    let damaged = |_| "the document is damaged or password-protected".to_owned();
    let (body, paragraphs): (_, &[&str]) = match kind {
        Kind::Odt => ("office:text", &["text:p", "text:h"]),
        Kind::Docx => ("w:body", &["w:p"]),
    };
    let mut reader = Reader::from_str(xml);
    reader.config_mut().expand_empty_elements = true;
    let mut lines: Vec<String> = Vec::new();
    let mut open: Vec<Open> = Vec::new();
    let mut hidden = 0;
    let mut in_body = false;
    let mut found_body = false;
    // Word keeps text in w:t only.
    let mut in_text = kind == Kind::Odt;
    loop {
        let piece = match reader.read_event().map_err(|e| damaged(e.to_string()))? {
            Event::Eof => break,
            Event::Start(_) if hidden > 0 => {
                hidden += 1;
                continue;
            }
            Event::End(_) if hidden > 0 => {
                hidden -= 1;
                continue;
            }
            _ if hidden > 0 => continue,
            Event::Start(e) => {
                let name = e.name();
                let name: &str = name.as_ref();
                if is_hidden(name) {
                    hidden = 1;
                    continue;
                }
                if name == body {
                    in_body = true;
                    found_body = true;
                } else if in_body && paragraphs.contains(&name) {
                    open.push(Open { line: lines.len(), after_space: true });
                    lines.push(String::new());
                }
                match name {
                    "w:t" => {
                        in_text = true;
                        continue;
                    }
                    "text:tab" | "w:tab" => Piece::Tab,
                    "text:line-break" | "w:br" | "w:cr" => Piece::Break,
                    "w:noBreakHyphen" => Piece::Text("\u{2011}".into()),
                    "text:s" => {
                        let count = e
                            .attributes()
                            .flatten()
                            .find(|a| AsRef::<str>::as_ref(&a.key) == "text:c")
                            .and_then(|a| a.value.parse::<usize>().ok());
                        // Bounded, as it is only a number in the file.
                        Piece::Spaces(count.unwrap_or(1).min(10_000))
                    }
                    _ => continue,
                }
            }
            Event::End(e) => {
                let name = e.name();
                let name: &str = name.as_ref();
                if name == body {
                    in_body = false;
                } else if name == "w:t" {
                    in_text = false;
                } else if in_body && paragraphs.contains(&name) {
                    open.pop();
                }
                continue;
            }
            Event::Text(e) => Piece::Text(e.xml10_content().into_owned()),
            Event::CData(e) => Piece::Text(e.xml10_content().into_owned()),
            Event::GeneralRef(e) => {
                let c = match e.resolve_char_ref().map_err(|e| damaged(e.to_string()))? {
                    Some(c) => c,
                    None => match e.xml10_content().as_ref() {
                        "amp" => '&',
                        "lt" => '<',
                        "gt" => '>',
                        "quot" => '"',
                        "apos" => '\'',
                        _ => return Err(damaged(String::new())),
                    },
                };
                Piece::Text(c.to_string())
            }
            _ => continue,
        };
        // Outside a paragraph there is only the file's own layout.
        let Some(paragraph) = open.last_mut() else { continue };
        let line = &mut lines[paragraph.line];
        match piece {
            Piece::Tab => line.push('\t'),
            Piece::Break => line.push('\n'),
            Piece::Spaces(count) => line.extend(std::iter::repeat_n(' ', count)),
            Piece::Text(_) if !in_text => continue,
            Piece::Text(text) if kind == Kind::Docx => line.push_str(&text),
            Piece::Text(text) => {
                // In .odt a run of white space is one space, and none at the start.
                for c in text.chars() {
                    let space = matches!(c, ' ' | '\t' | '\n' | '\r');
                    if !space {
                        line.push(c);
                    } else if !paragraph.after_space {
                        line.push(' ');
                    }
                    paragraph.after_space = space;
                }
                continue;
            }
        }
        paragraph.after_space = false;
    }
    if !found_body {
        return Err("the document has no text in it".into());
    }
    Ok(lines.join("\n").replace("\r\n", "\n").replace('\r', "\n"))
}

fn to_xml(text: &str, kind: Kind) -> Result<String, String> {
    // XML has no way to write these at all.
    if text.chars().any(|c| (c < ' ' && c != '\n' && c != '\t') || matches!(c, '\u{fffe}' | '\u{ffff}')) {
        return Err("the text has control characters, which this type of file cannot hold".into());
    }
    let mut xml = String::with_capacity(text.len() * 2);
    match kind {
        Kind::Odt => {
            xml.push_str(r#"<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3"><office:body><office:text>"#);
            for line in text.split('\n') {
                xml.push_str("<text:p>");
                odt_line(&mut xml, line);
                xml.push_str("</text:p>");
            }
            xml.push_str("</office:text></office:body></office:document-content>");
        }
        Kind::Docx => {
            xml.push_str(r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>"#);
            for line in text.split('\n') {
                xml.push_str("<w:p>");
                for (i, part) in line.split('\t').enumerate() {
                    if i > 0 {
                        xml.push_str("<w:r><w:tab/></w:r>");
                    }
                    if !part.is_empty() {
                        xml.push_str(r#"<w:r><w:t xml:space="preserve">"#);
                        part.chars().for_each(|c| escape(&mut xml, c));
                        xml.push_str("</w:t></w:r>");
                    }
                }
                xml.push_str("</w:p>");
            }
            xml.push_str("</w:body></w:document>");
        }
    }
    Ok(xml)
}

fn escape(xml: &mut String, c: char) {
    match c {
        '&' => xml.push_str("&amp;"),
        '<' => xml.push_str("&lt;"),
        '>' => xml.push_str("&gt;"),
        c => xml.push(c),
    }
}

/// Only a single space between other characters may be written as it is.
fn odt_line(xml: &mut String, line: &str) {
    let mut chars = line.chars().peekable();
    let mut after_text = false;
    while let Some(c) = chars.next() {
        match c {
            '\t' => xml.push_str("<text:tab/>"),
            ' ' => {
                let mut count = 1;
                while chars.next_if_eq(&' ').is_some() {
                    count += 1;
                }
                if after_text && chars.peek().is_some_and(|c| *c != '\t') {
                    xml.push(' ');
                    count -= 1;
                }
                if count > 0 {
                    xml.push_str(&format!(r#"<text:s text:c="{count}"/>"#));
                }
            }
            c => escape(xml, c),
        }
        after_text = !matches!(c, ' ' | '\t');
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BOTH: [Kind; 2] = [Kind::Odt, Kind::Docx];

    fn zip_of(parts: &[(&str, &str)]) -> Vec<u8> {
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        for (name, contents) in parts {
            zip.start_file(*name, SimpleFileOptions::default()).unwrap();
            zip.write_all(contents.as_bytes()).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    fn odt(body: &str) -> Vec<u8> {
        zip_of(&[(
            "content.xml",
            &format!("<office:document-content>\n <office:automatic-styles/>\n <office:body><office:text>{body}</office:text></office:body></office:document-content>"),
        )])
    }

    fn docx(body: &str) -> Vec<u8> {
        zip_of(&[("word/document.xml", &format!("<w:document><w:body>{body}</w:body></w:document>"))])
    }

    #[test]
    fn goes_by_the_extension() {
        assert_eq!(kind(Path::new("a/Letter.ODT")), Some(Kind::Odt));
        assert_eq!(kind(Path::new("b.docx")), Some(Kind::Docx));
        assert_eq!(kind(Path::new("odt")), None);
        assert_eq!(kind(Path::new("c.txt")), None);
    }

    #[test]
    fn round_trips_any_text() {
        for text in [
            "",
            "\n",
            "one\n\ntwo\n",
            "  leading,  double,   triple and trailing  ",
            "\ta\t\tb \t c\t ",
            "<b> & \"quotes\" 'too' &amp; ]]>",
            "é 日本語 🐈 \u{a0} \u{2028}",
        ] {
            for kind in BOTH {
                let bytes = write(text, kind).unwrap();
                assert_eq!(read(&bytes, kind).unwrap(), text, "{kind:?}");
                assert!(!has_formatting(&bytes, kind), "{kind:?} {text:?}");
                assert_eq!(bytes, write(text, kind).unwrap());
            }
        }
    }

    #[test]
    fn reads_the_text_of_a_formatted_odt() {
        let bytes = odt(
            "<text:tracked-changes><text:p>deleted</text:p></text:tracked-changes>\n\
             <text:h>Title</text:h>\n<text:p>  Some <text:span>bold</text:span>\n   text<text:s text:c=\"2\"/>&amp;<text:tab/>more\
             <text:note><text:note-body><text:p>a footnote</text:p></text:note-body></text:note><text:line-break/>next</text:p>\
             <text:list><text:list-item><text:p>item</text:p></text:list-item></text:list><text:p/>",
        );
        assert_eq!(read(&bytes, Kind::Odt).unwrap(), "Title\nSome bold text  &\tmore\nnext\nitem\n");
        assert!(has_formatting(&bytes, Kind::Odt));
    }

    #[test]
    fn reads_the_text_of_a_formatted_docx() {
        let bytes = docx(
            "<w:p><w:pPr><w:tabs><w:tab w:val=\"left\"/></w:tabs></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Bold</w:t></w:r>\n\
             <w:r><w:t xml:space=\"preserve\"> &#233; &lt;</w:t><w:tab/><w:t>x</w:t><w:br/><w:t>y</w:t></w:r></w:p>\
             <w:p><w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:instrText>PAGE</w:instrText></w:r></w:p>\
             <w:tbl><w:tr><w:tc><w:p><w:r><w:t>cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>",
        );
        assert_eq!(read(&bytes, Kind::Docx).unwrap(), "Bold é <\tx\ny\n\ncell");
        assert!(has_formatting(&bytes, Kind::Docx));
    }

    #[test]
    fn notices_formatting_outside_the_text() {
        let xml = to_xml("plain", Kind::Odt).unwrap();
        let styled = zip_of(&[
            ("mimetype", ODT_MIME),
            ("META-INF/manifest.xml", ODT_MANIFEST),
            ("content.xml", &xml),
            ("styles.xml", "<x/>"),
        ]);
        assert!(has_formatting(&styled, Kind::Odt));
    }

    #[test]
    fn refuses_what_it_cannot_read_or_write() {
        for kind in BOTH {
            assert!(read(b"plain text", kind).is_err());
            assert!(read(&zip_of(&[("other.xml", "<x/>")]), kind).is_err());
            assert!(write("form\u{c}feed", kind).is_err());
        }
        assert!(read(&zip_of(&[("content.xml", "<office:spreadsheet/>")]), Kind::Odt).is_err());
    }
}
