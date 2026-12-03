import { useRef, useState } from 'react';
import Modal from '../common/Modal.jsx';
import MapPicker from './MapPicker.jsx';

/**
 * "Sort by nearest to me" modal. Geolocation is requested automatically the
 * moment it opens (MapPicker autoLocate) and the coordinates are populated
 * immediately, so applying works even if the user never touches the map.
 */
export default function NearestLocationModal({ open, initialValue, onClose, onApply }) {
  const mapRef = useRef(null);
  const [point, setPoint] = useState(initialValue || null);

  return (
    <Modal
      open={open}
      size="lg"
      title="📍 رتّب حسب الأقرب ليك"
      onClose={onClose}
      onOpened={() => mapRef.current?.invalidateSize()}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            إلغاء
          </button>
          <button
            type="button"
            className="btn btn-cta"
            disabled={!point}
            onClick={() => onApply(point)}
            data-testid="apply-nearest"
          >
            رتّب حسب المسافة
          </button>
        </>
      }
    >
      <p className="small muted">هنستخدم موقعك علشان نرتّب الموردين من الأقرب للأبعد ونكتب المسافة جنب كل عرض.</p>
      {open ? (
        <MapPicker
          ref={mapRef}
          idPrefix="nearest"
          name="nearest"
          label="موقعك"
          value={point}
          onChange={setPoint}
          autoLocate
        />
      ) : null}
    </Modal>
  );
}
