@behavior @backend
Feature: Webhooks

  Scenario: Canonical webhook retries survive restart and concurrent delivery
    When I retry a signed webhook concurrently
    Then canonical webhook retries survive restart and concurrent delivery

  Scenario: Rotation revokes old tokens without exposing secrets in management
    When I rotate the webhook capability
    Then rotation revokes old tokens without exposing secrets in management

  Scenario: An individual endpoint stays disabled or deleted across restart while its owner lives
    When I disable and delete an endpoint while its owner remains
    Then an individual endpoint stays disabled or deleted across restart while its owner lives

  Scenario: Invalid ingress fails before Pi or storage and valid boundary traffic still runs
    When I send invalid and boundary webhook requests
    Then invalid ingress fails before Pi or storage and valid boundary traffic still runs
