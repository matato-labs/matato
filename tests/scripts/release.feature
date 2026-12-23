@releaseVersion
Feature: Release version selection
  Scenario: Preview a feature release locally
    Given a release repository with a feature after v1.2.3
    When I preview the local release version
    Then the release command prints only "1.3.0"
    And the only release tag is still "v1.2.3"
