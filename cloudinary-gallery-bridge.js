/**
 * Cloudinary Gallery Bridge
 * Script để kết nối giữa Cloudinary upload và Gallery display
 */

class CloudinaryGalleryBridge {
    constructor(options = {}) {
        this.galleryUrl = options.galleryUrl || window.location.origin + '/index.html';
        this.sessionId = options.sessionId || this.generateSessionId();
        this.autoRedirect = options.autoRedirect !== false;
        this.redirectDelay = options.redirectDelay || 2000;
    }

    // Tạo session ID duy nhất
    generateSessionId() {
        const now = new Date();
        const timestamp = now.toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
        const random = Math.random().toString(36).substring(2, 8);
        return `${timestamp}_${random}`;
    }

    // Gửi ảnh mới đến gallery
    async sendPhotoToGallery(cloudinaryResponse) {
        try {
            const photoData = {
                url: cloudinaryResponse.secure_url || cloudinaryResponse.url,
                public_id: cloudinaryResponse.public_id,
                filename: cloudinaryResponse.public_id + '.' + (cloudinaryResponse.format || 'jpg'),
                format: cloudinaryResponse.format || 'jpg',
                width: cloudinaryResponse.width,
                height: cloudinaryResponse.height,
                bytes: cloudinaryResponse.bytes,
                uploaded_at: new Date().toISOString(),
                session_id: this.sessionId
            };

            // Lưu vào localStorage
            const cacheKey = `gallery_${this.sessionId}`;
            let galleryData = JSON.parse(localStorage.getItem(cacheKey) || '{"photos": [], "session_id": "' + this.sessionId + '", "total_photos": 0}');
            
            // Thêm ảnh mới
            const existingPhoto = galleryData.photos.find(p => 
                p.public_id === photoData.public_id || p.url === photoData.url
            );
            
            if (!existingPhoto) {
                galleryData.photos.unshift(photoData);
                galleryData.total_photos = galleryData.photos.length;
                galleryData.updated_at = new Date().toISOString();
                galleryData.session_id = this.sessionId;
                
                localStorage.setItem(cacheKey, JSON.stringify(galleryData));
                console.log('✅ Đã lưu ảnh vào gallery:', photoData);
            }

            // Nếu gallery đang mở, gửi message
            this.notifyGallery(photoData);

            return photoData;
        } catch (error) {
            console.error('❌ Lỗi khi gửi ảnh đến gallery:', error);
            throw error;
        }
    }

    // Thông báo đến gallery window
    notifyGallery(photoData) {
        try {
            // Thử gửi message đến tất cả windows
            if (window.opener) {
                window.opener.postMessage({
                    type: 'NEW_PHOTO',
                    photo: photoData,
                    session_id: this.sessionId
                }, '*');
            }

            // Thử gửi message đến parent window (nếu trong iframe)
            if (window.parent && window.parent !== window) {
                window.parent.postMessage({
                    type: 'NEW_PHOTO',
                    photo: photoData,
                    session_id: this.sessionId
                }, '*');
            }

            // Broadcast đến tất cả tabs cùng origin
            if (typeof BroadcastChannel !== 'undefined') {
                const channel = new BroadcastChannel('photobooth_gallery');
                channel.postMessage({
                    type: 'NEW_PHOTO',
                    photo: photoData,
                    session_id: this.sessionId
                });
                channel.close();
            }
        } catch (error) {
            console.warn('Không thể gửi notification:', error);
        }
    }

    // Tạo URL gallery với session ID
    getGalleryUrl() {
        const url = new URL(this.galleryUrl);
        url.searchParams.set('session_id', this.sessionId);
        return url.toString();
    }

    // Tạo QR code URL
    getQRCodeUrl() {
        const galleryUrl = this.getGalleryUrl();
        // Sử dụng QR code service miễn phí
        return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(galleryUrl)}`;
    }

    // Redirect đến gallery
    redirectToGallery() {
        const galleryUrl = this.getGalleryUrl();
        console.log('🔗 Chuyển hướng đến gallery:', galleryUrl);
        
        if (this.autoRedirect) {
            setTimeout(() => {
                window.location.href = galleryUrl;
            }, this.redirectDelay);
        }
        
        return galleryUrl;
    }

    // Upload ảnh lên Cloudinary và gửi đến gallery
    async uploadAndSendToGallery(file, uploadPreset, cloudName) {
        try {
            console.log('📤 Đang upload ảnh lên Cloudinary...');
            
            const formData = new FormData();
            formData.append('file', file);
            formData.append('upload_preset', uploadPreset);
            formData.append('public_id', `photobooth_${this.sessionId}_${Date.now()}`);
            formData.append('folder', 'photobooth');

            const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                throw new Error(`Upload failed: ${response.status} ${response.statusText}`);
            }

            const cloudinaryResponse = await response.json();
            console.log('✅ Upload thành công:', cloudinaryResponse);

            // Gửi ảnh đến gallery
            const photoData = await this.sendPhotoToGallery(cloudinaryResponse);

            return {
                cloudinary: cloudinaryResponse,
                photo: photoData,
                galleryUrl: this.getGalleryUrl(),
                qrCodeUrl: this.getQRCodeUrl()
            };

        } catch (error) {
            console.error('❌ Lỗi upload:', error);
            throw error;
        }
    }

    // Tạo gallery từ nhiều ảnh
    async createGalleryFromPhotos(photos) {
        try {
            const galleryData = {
                session_id: this.sessionId,
                photos: photos.map(photo => ({
                    url: photo.secure_url || photo.url,
                    public_id: photo.public_id,
                    filename: photo.public_id + '.' + (photo.format || 'jpg'),
                    format: photo.format || 'jpg',
                    width: photo.width,
                    height: photo.height,
                    bytes: photo.bytes,
                    uploaded_at: new Date().toISOString()
                })),
                total_photos: photos.length,
                created_at: new Date().toISOString()
            };

            // Lưu vào localStorage
            const cacheKey = `gallery_${this.sessionId}`;
            localStorage.setItem(cacheKey, JSON.stringify(galleryData));

            console.log('✅ Đã tạo gallery với', photos.length, 'ảnh');
            return {
                galleryData,
                galleryUrl: this.getGalleryUrl(),
                qrCodeUrl: this.getQRCodeUrl()
            };

        } catch (error) {
            console.error('❌ Lỗi tạo gallery:', error);
            throw error;
        }
    }
}

// Export cho sử dụng
if (typeof module !== 'undefined' && module.exports) {
    module.exports = CloudinaryGalleryBridge;
} else {
    window.CloudinaryGalleryBridge = CloudinaryGalleryBridge;
}

// Utility functions
window.photobooth = window.photobooth || {};
window.photobooth.createGalleryBridge = function(options) {
    return new CloudinaryGalleryBridge(options);
};

// Listen for messages từ gallery
window.addEventListener('message', function(event) {
    if (event.data && event.data.type === 'GALLERY_READY') {
        console.log('📱 Gallery đã sẵn sàng nhận ảnh');
    }
});

console.log('🌉 Cloudinary Gallery Bridge loaded');
