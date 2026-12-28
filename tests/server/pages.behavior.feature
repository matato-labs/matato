@behavior @isolated
Feature: Pages

  Scenario: Serves static files with spaces and Unicode in their URL
    When I request a static file with a Unicode name
    Then Matato serves static files with spaces and Unicode in their URL
