import React, { useMemo, useState } from 'react';
import './SocietyEventsSection.css';

function formatEventDate(value) {
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function mapBookingToEvent(booking) {
  return {
    id: booking.id,
    name: booking.eventName,
    date: booking.date,
    time: booking.timeSlots?.[0]?.startTime || '',
    location: booking.venueName || 'Venue to be announced',
    attendees: booking.registrationCount || 0,
    description: booking.description || '',
  };
}

export default function SocietyEventsSection({
  society,
  bookings,
  loading,
  error,
  isCoordinator,
  onCreateEvent,
}) {
  const [activeTab, setActiveTab] = useState('upcoming');

  const societyEvents = useMemo(() => {
    return bookings.map(mapBookingToEvent);
  }, [bookings]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const upcomingEvents = societyEvents.filter((event) => (
    new Date(`${String(event.date).slice(0, 10)}T00:00:00`) >= today
  ));
  const pastEvents = societyEvents.filter((event) => (
    new Date(`${String(event.date).slice(0, 10)}T00:00:00`) < today
  ));
  const visibleEvents = activeTab === 'upcoming' ? upcomingEvents : pastEvents;

  return (
    <section className="society-events-section">
      <div className="section-container">
        <div className="events-header">
          <div className="events-title-row">
            <h2 className="section-heading-blue">
              <span>📅</span> Events & Activities
            </h2>
            {isCoordinator && (
              <button className="btn-primary btn-create-event" onClick={onCreateEvent}>
                + Create Event
              </button>
            )}
          </div>
          <p className="section-sub-desc">
            Discover upcoming events and explore past activities from {society.name}
          </p>
        </div>

        <div className="events-tabs">
          <button
            className={`event-tab ${activeTab === 'upcoming' ? 'active' : ''}`}
            onClick={() => setActiveTab('upcoming')}
          >
            🔮 Upcoming ({upcomingEvents.length})
          </button>
          <button
            className={`event-tab ${activeTab === 'past' ? 'active' : ''}`}
            onClick={() => setActiveTab('past')}
          >
            📸 Past Events ({pastEvents.length})
          </button>
        </div>

        {error && <p className="empty-state" role="alert">{error}</p>}
        {loading ? (
          <p role="status">Loading society events…</p>
        ) : (
          <div className="events-grid">
            {visibleEvents.map((event) => (
              <EventCard key={event.id} event={event} isPast={activeTab === 'past'} />
            ))}

            {!error && visibleEvents.length === 0 && (
              <div className="empty-state">
                <div className="empty-icon">📭</div>
                <p>No {activeTab} events at the moment</p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function EventCard({ event, isPast }) {
  return (
    <article className={`event-card card ${isPast ? 'past-event' : 'upcoming-event'}`}>
      {!isPast && (
        <div className="event-status" style={{ background: '#EEF8EE', borderColor: '#1A6B1A' }}>
          <span className="status-icon">✅</span>
          <span className="status-label" style={{ color: '#1A6B1A' }}>
            Approved & Live
          </span>
        </div>
      )}

      <div className="event-content">
        <h3 className="event-name">{event.name}</h3>
        <p className="event-desc">{event.description}</p>

        <div className="event-details">
          <div className="detail-item">
            <span className="detail-icon">📅</span>
            <span className="detail-text">{formatEventDate(event.date)}</span>
          </div>
          {event.time && (
            <div className="detail-item">
              <span className="detail-icon">🕐</span>
              <span className="detail-text">{event.time}</span>
            </div>
          )}
          <div className="detail-item">
            <span className="detail-icon">📍</span>
            <span className="detail-text">{event.location}</span>
          </div>
          <div className="detail-item">
            <span className="detail-icon">👥</span>
            <span className="detail-text">{event.attendees} registered</span>
          </div>
        </div>

        {!isPast && (
          <button className="btn-primary btn-rsvp" type="button">
            ✓ Interested
          </button>
        )}
      </div>
    </article>
  );
}
