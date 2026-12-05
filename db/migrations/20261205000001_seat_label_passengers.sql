-- The fleet listing said "4 Seats" (including the chauffeur) while bookings are limited to 3 passengers.
-- Show the verified passenger capacity everywhere, so the listing and the booking limit agree.
UPDATE vehicles
   SET published_seat_label = verified_passenger_capacity::text || ' Passengers'
 WHERE verified_passenger_capacity IS NOT NULL
   AND published_seat_label ~* '^[0-9]+ seats?$';
