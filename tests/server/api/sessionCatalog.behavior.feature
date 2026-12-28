@behavior @backend
Feature: Session catalog

  Scenario: Session rename pin archive and unarchive persist without losing history or bypassing catalog filters
    When I rename pin archive and restore a conversation
    Then session rename pin archive and unarchive persist without losing history or bypassing catalog filters

  Scenario: Session catalog pagination has stable fifty-item boundaries and rejects invalid filters
    When I page and filter a large session catalog
    Then session catalog pagination has stable fifty-item boundaries and rejects invalid filters
