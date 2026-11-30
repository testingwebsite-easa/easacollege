import React, { useState, useRef } from 'react';
import API_BASE_URL from '../api';

const ImageUpload = ({
    value,
    onUpload,
    onMultiUpload,
    multiple = false,
    placeholder = "Drag & Drop Image or Click to Upload",
    accept = "image/*"
}) => {
    const [uploading, setUploading] = useState(false);
    const [uploadStatus, setUploadStatus] = useState('Uploading...');
    const [preview, setPreview] = useState(value);
    const fileInputRef = useRef(null);

    const uploadSingleFile = async (file) => {
        const formData = new FormData();
        formData.append('image', file);

        const response = await fetch(`${API_BASE_URL}/api/upload`, {
            method: 'POST',
            body: formData,
        });
        const data = await response.json().catch(() => ({}));
        console.log("Upload API Response:", data);
        if (!response.ok || !data.url) {
            throw new Error(data.error || data.details || 'Upload failed');
        }
        return data.url;
    };

    const handleFiles = async (fileList) => {
        const files = Array.from(fileList || []).filter(Boolean);
        if (files.length === 0) return;

        if (!multiple || files.length === 1) {
            const file = files[0];
            if (file.type.startsWith('image/')) {
                const reader = new FileReader();
                reader.onloadend = () => setPreview(reader.result);
                reader.readAsDataURL(file);
            } else {
                setPreview(null);
            }

            setUploading(true);
            setUploadStatus('Uploading...');
            try {
                const url = await uploadSingleFile(file);
                if (multiple && onMultiUpload) {
                    onMultiUpload([url]);
                    setPreview('');
                } else if (onUpload) {
                    onUpload(url);
                    setPreview(url);
                }
            } catch (error) {
                console.error("Upload failed:", error);
                alert(error.message || "Upload failed");
                setPreview(value);
            } finally {
                setUploading(false);
                if (fileInputRef.current) fileInputRef.current.value = '';
            }
            return;
        }

        setUploading(true);
        const uploadedUrls = [];
        try {
            for (let i = 0; i < files.length; i += 1) {
                setUploadStatus(`Uploading ${i + 1} / ${files.length}...`);
                const url = await uploadSingleFile(files[i]);
                uploadedUrls.push(url);
            }
            if (onMultiUpload) {
                onMultiUpload(uploadedUrls);
                setPreview('');
            } else if (onUpload && uploadedUrls[0]) {
                onUpload(uploadedUrls[0]);
                setPreview(uploadedUrls[0]);
            }
        } catch (error) {
            console.error("Upload failed:", error);
            if (uploadedUrls.length > 0 && onMultiUpload) {
                onMultiUpload(uploadedUrls);
            }
            alert(error.message || "Upload failed");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const isPdf = (url) => url && url.toString().toLowerCase().endsWith('.pdf');

    React.useEffect(() => {
        setPreview(value);
    }, [value]);

    const handleClick = () => {
        fileInputRef.current.click();
    };

    const onDrop = (e) => {
        e.preventDefault();
        handleFiles(e.dataTransfer.files);
    };

    const onDragOver = (e) => {
        e.preventDefault();
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
            <div
                onClick={handleClick}
                onDrop={onDrop}
                onDragOver={onDragOver}
                style={{
                    width: '100%',
                    maxWidth: '100%',
                    boxSizing: 'border-box',
                    border: '2px dashed var(--glass-border)',
                    borderRadius: '12px',
                    padding: '1rem',
                    textAlign: 'center',
                    cursor: 'pointer',
                    background: 'rgba(255,255,255,0.02)',
                    transition: 'all 0.3s ease',
                    position: 'relative',
                    minHeight: '150px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'column',
                    overflow: 'hidden'
                }}
                className="image-upload-area"
            >
                {preview && !isPdf(preview) ? (
                    <img
                        src={preview}
                        alt="Preview"
                        style={{
                            maxWidth: '100%',
                            maxHeight: '200px',
                            objectFit: 'contain',
                            borderRadius: '8px'
                        }}
                    />
                ) : preview && isPdf(preview) ? (
                    <div style={{ color: 'var(--text-main)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', maxWidth: '100%' }}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-red-500">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="16" y1="13" x2="8" y2="13"></line>
                            <line x1="16" y1="17" x2="8" y2="17"></line>
                            <polyline points="10 9 9 9 8 9"></polyline>
                        </svg>
                        <span>PDF File Uploaded</span>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', maxWidth: '100%', overflowWrap: 'anywhere' }}>{preview.split('/').pop()}</span>
                    </div>
                ) : (
                    <div style={{ color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                            <circle cx="8.5" cy="8.5" r="1.5"></circle>
                            <polyline points="21 15 16 10 5 21"></polyline>
                        </svg>
                        <span>{placeholder}</span>
                    </div>
                )}

                {uploading && (
                    <div style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'rgba(0,0,0,0.5)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'white',
                        fontWeight: 'bold'
                    }}>
                        {uploadStatus}
                    </div>
                )}
            </div>
            <input
                type="file"
                multiple={multiple}
                ref={fileInputRef}
                onChange={(e) => handleFiles(e.target.files)}
                style={{ display: 'none' }}
                accept={accept}
            />
        </div>
    );
};

export default ImageUpload;
